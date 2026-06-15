"""
GestureX AI - standalone training script.

Trains a RandomForest gesture classifier from a JSON dataset of normalized
hand-landmark samples and saves it to model.pkl.

Dataset format (gesture_model/training_data.json):
[
  { "label": "Open Palm", "landmarks": [[x,y,z], ... 21 points ...] },
  ...
]

Usage:
    python gesture_model/train.py
"""
import os
import json
import numpy as np
import joblib

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DATA_PATH = os.path.join(BASE_DIR, "training_data.json")
MODEL_PATH = os.path.join(BASE_DIR, "model.pkl")


def raw_to_vector(raw_landmarks):
    pts = np.array(raw_landmarks, dtype=np.float32)
    wrist = pts[0].copy()
    pts -= wrist
    scale = np.linalg.norm(pts[9])
    if scale < 1e-6:
        scale = 1.0
    pts /= scale
    return pts.flatten()


def main():
    if not os.path.exists(DATA_PATH):
        print(f"No training data found at {DATA_PATH}")
        print("Record samples from the web UI (Custom Gesture Creator) first.")
        return

    with open(DATA_PATH) as f:
        store = json.load(f)

    X, y = [], []
    for s in store:
        try:
            X.append(raw_to_vector(s["landmarks"]))
            y.append(s["label"])
        except Exception:
            continue

    labels = sorted(set(y))
    if len(labels) < 2:
        print(f"Need at least 2 labels, found: {labels}")
        return

    from sklearn.ensemble import RandomForestClassifier
    from sklearn.model_selection import train_test_split

    X = np.array(X)
    y = np.array(y)
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.2, random_state=42)

    model = RandomForestClassifier(n_estimators=300, random_state=42)
    model.fit(Xtr, ytr)
    acc = model.score(Xte, yte)
    print(f"Trained on {len(X)} samples, {len(labels)} labels.")
    print(f"Validation accuracy: {acc*100:.1f}%")

    joblib.dump({"model": model, "labels": labels}, MODEL_PATH)
    print(f"Saved model -> {MODEL_PATH}")


if __name__ == "__main__":
    main()