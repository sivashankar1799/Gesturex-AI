"""
GestureX AI - Flask backend
Real-time hand gesture recognition with MediaPipe + OpenCV + Scikit-Learn.

Run:
    pip install -r requirements.txt
    python app.py
Then open http://localhost:5000
"""
import os
import io
import json
import time
import base64
import threading
from datetime import datetime

import numpy as np
import cv2

import eventlet
eventlet.monkey_patch()

from flask import Flask, render_template, request, jsonify, send_file
from flask_cors import CORS
from flask_socketio import SocketIO, emit

import mediapipe as mp
import joblib

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.pdfgen import canvas as pdfcanvas

# ---------------------------------------------------------------------------
# Paths & configuration
# ---------------------------------------------------------------------------
BASE_DIR = os.path.abspath(os.path.dirname(__file__))
MODEL_DIR = os.path.join(BASE_DIR, "gesture_model")
MODEL_PATH = os.path.join(MODEL_DIR, "model.pkl")
GESTURES_PATH = os.path.join(MODEL_DIR, "gestures.json")
TRAIN_DATA_PATH = os.path.join(MODEL_DIR, "training_data.json")

os.makedirs(MODEL_DIR, exist_ok=True)

# ---------------------------------------------------------------------------
# Flask / SocketIO app
# ---------------------------------------------------------------------------
app = Flask(__name__)
app.config["SECRET_KEY"] = "gesturex-ai-secret"
CORS(app)
socketio = SocketIO(app, cors_allowed_origins="*", async_mode="eventlet",
                    max_http_buffer_size=20 * 1024 * 1024)

# ---------------------------------------------------------------------------
# MediaPipe Hands
# ---------------------------------------------------------------------------
mp_hands = mp.solutions.hands
mp_draw = mp.solutions.drawing_utils
mp_styles = mp.solutions.drawing_styles

# One detector instance protected by a lock (single worker, eventlet).
hands_detector = mp_hands.Hands(
    static_image_mode=False,
    max_num_hands=2,
    min_detection_confidence=0.6,
    min_tracking_confidence=0.5,
)
detector_lock = threading.Lock()

HAND_CONNECTIONS = list(mp_hands.HAND_CONNECTIONS)

# ---------------------------------------------------------------------------
# Default gesture definitions
# ---------------------------------------------------------------------------
DEFAULT_GESTURES = {
    "Open Palm":        {"command": "Activate AI",          "color": "#00f5ff"},
    "Fist":             {"command": "Stop AI",              "color": "#ff00aa"},
    "Thumbs Up":        {"command": "Confirm",              "color": "#00ff88"},
    "Peace Sign":       {"command": "Screenshot",           "color": "#ffd500"},
    "Pointing Finger":  {"command": "Cursor Control mode",  "color": "#0080ff"},
    "OK Sign":          {"command": "Acknowledge",          "color": "#aa66ff"},
    "Rock Sign":        {"command": "Custom Trigger",       "color": "#ff6600"},
}


def load_gestures():
    if not os.path.exists(GESTURES_PATH):
        with open(GESTURES_PATH, "w") as f:
            json.dump(DEFAULT_GESTURES, f, indent=2)
        return dict(DEFAULT_GESTURES)
    with open(GESTURES_PATH) as f:
        return json.load(f)


def save_gestures(g):
    with open(GESTURES_PATH, "w") as f:
        json.dump(g, f, indent=2)


GESTURES = load_gestures()

# ---------------------------------------------------------------------------
# In-memory state
# ---------------------------------------------------------------------------
gesture_history = []        # [{gesture, command, confidence, time}]
HISTORY_MAX = 200

# ---------------------------------------------------------------------------
# Landmark feature extraction
# ---------------------------------------------------------------------------
def landmarks_to_vector(landmarks):
    """Normalize 21 landmarks (x,y,z) to a translation/scale invariant vector."""
    pts = np.array([[lm.x, lm.y, lm.z] for lm in landmarks], dtype=np.float32)
    wrist = pts[0].copy()
    pts -= wrist  # translation invariant
    scale = np.linalg.norm(pts[9])  # middle finger MCP distance
    if scale < 1e-6:
        scale = 1.0
    pts /= scale
    return pts.flatten()


def raw_to_vector(raw_landmarks):
    """raw_landmarks: list of [x,y,z]."""
    pts = np.array(raw_landmarks, dtype=np.float32)
    wrist = pts[0].copy()
    pts -= wrist
    scale = np.linalg.norm(pts[9])
    if scale < 1e-6:
        scale = 1.0
    pts /= scale
    return pts.flatten()

# ---------------------------------------------------------------------------
# Heuristic (rule-based) classifier - works with no training data
# ---------------------------------------------------------------------------
def _finger_states(lm):
    """Return [thumb, index, middle, ring, pinky] booleans (extended?)."""
    pts = np.array([[p.x, p.y, p.z] for p in lm], dtype=np.float32)
    tips = [4, 8, 12, 16, 20]
    pips = [3, 6, 10, 14, 18]
    states = []
    # Thumb: compare x of tip vs ip (depends on handedness; use distance heuristic)
    thumb_ext = np.linalg.norm(pts[4] - pts[5]) > np.linalg.norm(pts[3] - pts[5]) * 1.1
    states.append(thumb_ext)
    for tip, pip in zip(tips[1:], pips[1:]):
        states.append(pts[tip][1] < pts[pip][1])  # tip above pip => extended
    return states


def heuristic_classify(lm):
    s = _finger_states(lm)
    thumb, index, middle, ring, pinky = s
    count = sum(s[1:])  # finger count excluding thumb

    pts = np.array([[p.x, p.y, p.z] for p in lm], dtype=np.float32)
    # OK sign: thumb tip close to index tip, others extended
    ok_dist = np.linalg.norm(pts[4] - pts[8])

    if ok_dist < 0.06 and middle and ring and pinky:
        return "OK Sign", 0.82
    if index and middle and ring and pinky and thumb:
        return "Open Palm", 0.9
    if not index and not middle and not ring and not pinky:
        return "Fist", 0.9
    if thumb and not index and not middle and not ring and not pinky:
        return "Thumbs Up", 0.85
    if index and middle and not ring and not pinky:
        return "Peace Sign", 0.85
    if index and not middle and not ring and not pinky:
        return "Pointing Finger", 0.85
    if index and pinky and not middle and not ring:
        return "Rock Sign", 0.82
    return "Unknown", 0.4


# ---------------------------------------------------------------------------
# ML classifier (loaded if present)
# ---------------------------------------------------------------------------
ml_model = None
ml_labels = None


def load_model():
    global ml_model, ml_labels
    if os.path.exists(MODEL_PATH):
        try:
            bundle = joblib.load(MODEL_PATH)
            ml_model = bundle["model"]
            ml_labels = bundle["labels"]
            print(f"[GestureX] Loaded ML model with labels: {ml_labels}")
        except Exception as e:
            print(f"[GestureX] Could not load model: {e}")
            ml_model = None


load_model()


def classify(lm):
    """Try ML model, fall back to heuristic."""
    if ml_model is not None:
        try:
            vec = landmarks_to_vector(lm).reshape(1, -1)
            probs = ml_model.predict_proba(vec)[0]
            idx = int(np.argmax(probs))
            conf = float(probs[idx])
            if conf >= 0.55:
                return ml_labels[idx], conf
        except Exception:
            pass
    return heuristic_classify(lm)

# ---------------------------------------------------------------------------
# Swipe detection (per hand) using fingertip x over time
# ---------------------------------------------------------------------------
class SwipeTracker:
    def __init__(self):
        self.buf = []  # (t, x, y)

    def update(self, x, y):
        now = time.time()
        self.buf.append((now, x, y))
        self.buf = [b for b in self.buf if now - b[0] < 0.6]
        if len(self.buf) < 5:
            return None
        dx = self.buf[-1][1] - self.buf[0][1]
        dy = self.buf[-1][2] - self.buf[0][2]
        if abs(dx) > 0.35 and abs(dx) > abs(dy) * 1.4:
            self.buf = []
            return "Swipe Right" if dx > 0 else "Swipe Left"
        if dy > 0.35 and dy > abs(dx) * 1.4:
            self.buf = []
            return "Swipe Down"
        return None


swipe_trackers = {}

# ---------------------------------------------------------------------------
# Frame processing
# ---------------------------------------------------------------------------
def process_frame(bgr):
    """Run MediaPipe, draw overlay, classify gestures.
    Returns (annotated_bgr, result_dict)."""
    h, w = bgr.shape[:2]
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    rgb.flags.writeable = False
    with detector_lock:
        results = hands_detector.process(rgb)
    rgb.flags.writeable = True

    out = bgr.copy()
    hands_out = []

    if results.multi_hand_landmarks:
        for i, hand_lms in enumerate(results.multi_hand_landmarks):
            handed = "Right"
            if results.multi_handedness and i < len(results.multi_handedness):
                handed = results.multi_handedness[i].classification[0].label

            # color per hand
            spec_color = (255, 245, 0) if handed == "Right" else (170, 0, 255)
            mp_draw.draw_landmarks(
                out, hand_lms, mp_hands.HAND_CONNECTIONS,
                mp_draw.DrawingSpec(color=spec_color, thickness=2, circle_radius=3),
                mp_draw.DrawingSpec(color=(0, 245, 255), thickness=2),
            )

            gesture, conf = classify(hand_lms.landmark)

            # swipe detection on index fingertip
            key = handed
            if key not in swipe_trackers:
                swipe_trackers[key] = SwipeTracker()
            tip = hand_lms.landmark[8]
            swipe = swipe_trackers[key].update(tip.x, tip.y)

            lm_list = [[lm.x, lm.y, lm.z] for lm in hand_lms.landmark]
            hands_out.append({
                "handedness": handed,
                "gesture": gesture,
                "confidence": round(conf, 3),
                "command": GESTURES.get(gesture, {}).get("command", ""),
                "swipe": swipe,
                "landmarks": lm_list,
            })

    # HUD scanline tint
    return out, {"hands": hands_out, "w": w, "h": h}


def decode_data_url(data_url):
    if "," in data_url:
        data_url = data_url.split(",", 1)[1]
    raw = base64.b64decode(data_url)
    arr = np.frombuffer(raw, np.uint8)
    return cv2.imdecode(arr, cv2.IMREAD_COLOR)


def encode_data_url(bgr, quality=70):
    ok, buf = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, quality])
    if not ok:
        return None
    return "data:image/jpeg;base64," + base64.b64encode(buf).decode("ascii")

# ---------------------------------------------------------------------------
# Air writing recognition (lightweight stroke -> text)
# ---------------------------------------------------------------------------
def recognize_strokes(points, width, height):
    """Very lightweight digit/shape heuristic recognizer based on stroke
    geometry. Returns a recognized string. (No heavy CNN dependency.)"""
    if not points or len(points) < 5:
        return ""
    pts = np.array(points, dtype=np.float32)
    xs, ys = pts[:, 0], pts[:, 1]
    minx, maxx, miny, maxy = xs.min(), xs.max(), ys.min(), ys.max()
    bw = max(maxx - minx, 1)
    bh = max(maxy - miny, 1)
    aspect = bw / bh

    # number of direction changes (corners)
    dirs = np.diff(pts, axis=0)
    angles = np.arctan2(dirs[:, 1], dirs[:, 0])
    dchange = np.sum(np.abs(np.diff(angles)) > 0.9)

    closed = np.linalg.norm(pts[0] - pts[-1]) < 0.18 * max(bw, bh)

    # crude classification into a glyph
    if closed and dchange < 6 and 0.6 < aspect < 1.5:
        return "O"
    if aspect > 2.2 and dchange < 3:
        return "-"
    if aspect < 0.45 and dchange < 3:
        return "I"
    if dchange >= 6:
        return "S"
    if dchange in (2, 3):
        return "L"
    return "?"

# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/gestures", methods=["GET"])
def api_gestures():
    return jsonify(GESTURES)


@app.route("/api/gestures", methods=["POST"])
def api_add_gesture():
    data = request.get_json(force=True)
    name = data.get("name", "").strip()
    command = data.get("command", "").strip() or "Custom Trigger"
    color = data.get("color", "#00f5ff")
    if not name:
        return jsonify({"ok": False, "error": "name required"}), 400
    GESTURES[name] = {"command": command, "color": color}
    save_gestures(GESTURES)
    return jsonify({"ok": True, "gestures": GESTURES})


@app.route("/api/history", methods=["GET"])
def api_history():
    return jsonify(gesture_history[-20:])


@app.route("/api/history", methods=["POST"])
def api_log_history():
    data = request.get_json(force=True)
    entry = {
        "gesture": data.get("gesture", "Unknown"),
        "command": data.get("command", ""),
        "confidence": data.get("confidence", 0),
        "time": datetime.now().strftime("%H:%M:%S"),
    }
    gesture_history.append(entry)
    if len(gesture_history) > HISTORY_MAX:
        del gesture_history[:-HISTORY_MAX]
    return jsonify({"ok": True})


@app.route("/api/train", methods=["POST"])
def api_train():
    """Accept training samples and retrain a RandomForest classifier."""
    data = request.get_json(force=True)
    samples = data.get("samples", [])  # [{label, landmarks:[[x,y,z]*21]}]
    if not samples:
        return jsonify({"ok": False, "error": "no samples"}), 400

    # merge with persistent store
    store = []
    if os.path.exists(TRAIN_DATA_PATH):
        try:
            with open(TRAIN_DATA_PATH) as f:
                store = json.load(f)
        except Exception:
            store = []
    store.extend(samples)
    with open(TRAIN_DATA_PATH, "w") as f:
        json.dump(store, f)

    X, y = [], []
    for s in store:
        try:
            X.append(raw_to_vector(s["landmarks"]))
            y.append(s["label"])
        except Exception:
            continue

    labels = sorted(set(y))
    if len(labels) < 2:
        return jsonify({"ok": False,
                        "error": "Need at least 2 distinct labels to train.",
                        "labels": labels}), 400

    from sklearn.ensemble import RandomForestClassifier
    model = RandomForestClassifier(n_estimators=200, random_state=42)
    model.fit(np.array(X), np.array(y))
    joblib.dump({"model": model, "labels": labels}, MODEL_PATH)
    load_model()
    return jsonify({"ok": True, "samples": len(X), "labels": labels})


@app.route("/api/airwrite", methods=["POST"])
def api_airwrite():
    data = request.get_json(force=True)
    points = data.get("points", [])
    width = data.get("width", 640)
    height = data.get("height", 480)
    text = recognize_strokes(points, width, height)
    return jsonify({"ok": True, "text": text})


@app.route("/api/chat", methods=["POST"])
def api_chat():
    data = request.get_json(force=True)
    msg = (data.get("message") or "").strip().lower()
    gesture = data.get("gesture", "")

    reply = "Command received. GestureX AI standing by."
    if "hello" in msg or "hi" in msg:
        reply = "Greetings, operator. Neural interface online."
    elif "screenshot" in msg or gesture == "Peace Sign":
        reply = "Capturing tactical frame. Screenshot saved."
    elif "activate" in msg or gesture == "Open Palm":
        reply = "AI core activated. All systems nominal."
    elif "stop" in msg or gesture == "Fist":
        reply = "AI core suspended. Awaiting your command."
    elif "confirm" in msg or gesture == "Thumbs Up":
        reply = "Confirmed. Executing requested operation."
    elif "help" in msg:
        reply = "Available gestures: Open Palm, Fist, Thumbs Up, Peace, Point, OK, Rock, Swipe."
    elif "status" in msg:
        reply = f"Logged {len(gesture_history)} gestures this session. Tracking optimal."
    elif msg:
        reply = f"Processing directive: '{data.get('message')}'. Acknowledged."
    return jsonify({"ok": True, "reply": reply})


@app.route("/api/export/pdf", methods=["GET"])
def api_export_pdf():
    buf = io.BytesIO()
    c = pdfcanvas.Canvas(buf, pagesize=A4)
    width, height = A4

    c.setFillColor(colors.HexColor("#0a0a0f"))
    c.rect(0, 0, width, height, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#00f5ff"))
    c.setFont("Helvetica-Bold", 22)
    c.drawString(20 * mm, height - 25 * mm, "GestureX AI — Gesture Log")
    c.setFont("Helvetica", 10)
    c.setFillColor(colors.HexColor("#0080ff"))
    c.drawString(20 * mm, height - 32 * mm,
                 "Generated: " + datetime.now().strftime("%Y-%m-%d %H:%M:%S"))

    c.setStrokeColor(colors.HexColor("#00f5ff"))
    c.line(20 * mm, height - 35 * mm, width - 20 * mm, height - 35 * mm)

    y = height - 45 * mm
    c.setFont("Helvetica-Bold", 10)
    c.setFillColor(colors.HexColor("#ffffff"))
    c.drawString(20 * mm, y, "TIME")
    c.drawString(55 * mm, y, "GESTURE")
    c.drawString(105 * mm, y, "COMMAND")
    c.drawString(165 * mm, y, "CONF")
    y -= 7 * mm

    c.setFont("Helvetica", 9)
    for e in gesture_history[-60:]:
        if y < 20 * mm:
            c.showPage()
            c.setFillColor(colors.HexColor("#0a0a0f"))
            c.rect(0, 0, width, height, fill=1, stroke=0)
            y = height - 20 * mm
            c.setFont("Helvetica", 9)
        c.setFillColor(colors.HexColor("#cfeffff0".replace("0", "")[:7] or "#cffff0"))
        c.setFillColor(colors.HexColor("#c8f7ff"))
        c.drawString(20 * mm, y, str(e.get("time", "")))
        c.drawString(55 * mm, y, str(e.get("gesture", "")))
        c.drawString(105 * mm, y, str(e.get("command", "")))
        c.drawString(165 * mm, y, f"{float(e.get('confidence',0))*100:.0f}%")
        y -= 6 * mm

    c.showPage()
    c.save()
    buf.seek(0)
    return send_file(buf, mimetype="application/pdf", as_attachment=True,
                     download_name="gesturex_log.pdf")

# ---------------------------------------------------------------------------
# WebSocket: stream frames
# ---------------------------------------------------------------------------
@socketio.on("connect")
def on_connect():
    emit("status", {"msg": "connected", "model": "ml" if ml_model else "heuristic"})


@socketio.on("frame")
def on_frame(data):
    """Client sends a base64 jpeg. We process and return annotated frame + result."""
    try:
        img = decode_data_url(data.get("image", ""))
        if img is None:
            return
        annotated, result = process_frame(img)
        # log strongest gesture
        if result["hands"]:
            best = max(result["hands"], key=lambda h: h["confidence"])
            result["primary"] = best
        emit("result", {
            "image": encode_data_url(annotated),
            "result": result,
        })
    except Exception as e:
        emit("status", {"msg": "error", "error": str(e)})


@socketio.on("log_gesture")
def on_log(data):
    entry = {
        "gesture": data.get("gesture", "Unknown"),
        "command": data.get("command", ""),
        "confidence": data.get("confidence", 0),
        "time": datetime.now().strftime("%H:%M:%S"),
    }
    gesture_history.append(entry)
    if len(gesture_history) > HISTORY_MAX:
        del gesture_history[:-HISTORY_MAX]


# ---------------------------------------------------------------------------
if __name__ == "__main__":
    print("=" * 60)
    print(" GestureX AI  —  http://localhost:5000")
    print("=" * 60)
    socketio.run(app, host="0.0.0.0", port=5000, debug=False)