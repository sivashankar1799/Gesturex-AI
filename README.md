# ✋ GestureX AI

> Futuristic AI-powered Hand Gesture Recognition Web Application built using Flask, MediaPipe, OpenCV, Socket.IO, and Machine Learning.

![Python](https://img.shields.io/badge/Python-3.10+-blue)
![Flask](https://img.shields.io/badge/Flask-Web%20Framework-green)
![MediaPipe](https://img.shields.io/badge/MediaPipe-Hand%20Tracking-orange)
![OpenCV](https://img.shields.io/badge/OpenCV-Computer%20Vision-red)
![License](https://img.shields.io/badge/License-MIT-yellow)

---

## 🚀 Overview

GestureX AI is a futuristic web-based gesture recognition system that allows users to interact with an AI interface using real-time hand gestures captured through a webcam.

The system utilizes **MediaPipe Hand Tracking**, **OpenCV**, and **Machine Learning** to detect, classify, and respond to hand gestures with an immersive cyberpunk-inspired UI.

---

## ✨ Features

### 🎥 Real-Time Hand Tracking

* Webcam-based hand detection
* Supports multiple hands
* Real-time landmark extraction
* MediaPipe-powered tracking

### 🤖 Gesture Recognition

Recognizes gestures such as:

* Open Palm
* Fist
* Thumbs Up
* Peace Sign
* Pointing Finger
* OK Sign
* Rock Sign

### ⚡ AI Command System

Each gesture can trigger actions:

| Gesture         | Command             |
| --------------- | ------------------- |
| Open Palm       | Activate AI         |
| Fist            | Stop AI             |
| Thumbs Up       | Confirm             |
| Peace Sign      | Screenshot          |
| Pointing Finger | Cursor Control Mode |
| OK Sign         | Acknowledge         |
| Rock Sign       | Custom Trigger      |

### 🎨 Futuristic Dashboard

* Cyberpunk UI
* Animated HUD Interface
* Live Gesture Confidence Meter
* AI Status Panel
* Particle Effects
* Radar Visualization

### ✍ Air Drawing

* Draw in the air using hand movements
* Live canvas rendering
* Clear drawing functionality

### 📊 Analytics

* Gesture History
* Confidence Tracking
* Usage Statistics

### 📄 PDF Export

* Export gesture session reports
* Save recognition history
* Generate professional reports

### 🔊 Voice Feedback

* Audio response system
* Gesture notifications
* AI status announcements

---

## 🏗 Project Structure

```text
gesturex-ai/
│
├── app.py
│
├── gesture_model/
│   ├── gestures.json
│   └── train.py
│
├── static/
│   ├── css/
│   │   └── style.css
│   │
│   └── js/
│       ├── main.js
│       ├── gestures.js
│       ├── airwrite.js
│       ├── particles.js
│       └── skeleton.js
│
├── templates/
│   └── index.html
│
├── requirements.txt
└── README.md
```

---

## 🛠 Technologies Used

### Backend

* Python
* Flask
* Flask-SocketIO
* Flask-CORS

### Computer Vision

* OpenCV
* MediaPipe

### Machine Learning

* Scikit-Learn
* Joblib
* NumPy

### Frontend

* HTML5
* CSS3
* JavaScript
* Socket.IO
* Three.js
* Chart.js

### Reporting

* ReportLab

---

## 📦 Installation

### 1️⃣ Clone Repository

```bash
git clone https://github.com/yourusername/gesturex-ai.git
cd gesturex-ai
```

### 2️⃣ Create Virtual Environment

```bash
python -m venv venv
```

### Windows

```bash
venv\Scripts\activate
```

### Linux / Mac

```bash
source venv/bin/activate
```

### 3️⃣ Install Dependencies

```bash
pip install -r requirements.txt
```

### 4️⃣ Run Application

```bash
python app.py
```

---

## 🌐 Open Browser

```text
http://localhost:5000
```

---

## 📸 Screenshots

### Dashboard

* Live Camera Feed
* AI Gesture Recognition
* Confidence Tracking
* Gesture Analytics

<img width="1872" height="892" alt="image" src="https://github.com/user-attachments/assets/f0e4ebde-da59-4a00-b3a6-fc299c04c40f" />

<img width="1917" height="882" alt="image" src="https://github.com/user-attachments/assets/9fcf6993-960b-4b8c-aa0e-07f5d69ca458" />


### Air Draw Mode

* Draw using finger movements
* Real-time rendering
* Gesture-based interaction

<img width="1915" height="851" alt="image" src="https://github.com/user-attachments/assets/587aa4c7-e325-4708-a838-337a03b25c5d" />

  

## 🧠 How It Works

1. Webcam captures live video.
2. MediaPipe detects hand landmarks.
3. Landmarks are converted into feature vectors.
4. Machine Learning model classifies gesture.
5. Flask-SocketIO sends results to the frontend.
6. Dashboard updates in real time.
7. Commands are triggered based on detected gesture.

---

## 🔮 Future Enhancements

* Voice Assistant Integration
* AI Chatbot Control
* Virtual Mouse
* Virtual Keyboard
* Sign Language Recognition
* Smart Home Control
* Multi-User Gesture Tracking
* Custom Gesture Training
* AR/VR Integration

---

## 👨‍💻 Author

**Siva Shankar**

Passionate about:

* Artificial Intelligence
* Cybersecurity
* Computer Vision
* Machine Learning
* Web Development

---

## 🤝 Contributions

Contributions are welcome.

```bash
Fork the repository
Create a feature branch
Commit changes
Push updates
Create a Pull Request
```

---

## 📜 License

This project is licensed under the MIT License.

---

## ⭐ Support

If you found this project useful:

⭐ Star the repository

🍴 Fork the project

📢 Share it with others

---

### "Control the Future with Your Hands."

### GestureX AI ✋🤖
