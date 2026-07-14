
import random
import sqlite3
from datetime import datetime
from pathlib import Path

from flask import Flask, g, jsonify, render_template, request

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "typing_test.db"

app = Flask(__name__)

# ---------------------------------------------------------------------------
# Text bank: sample passages grouped by difficulty.
# Difficulty is a rough proxy based on sentence length / vocabulary.
# ---------------------------------------------------------------------------
TEXT_BANK = {
    "easy": [
        "The sun was warm and the sky was blue. Birds sang in the trees "
        "as the children played in the park near the old wooden bench.",
        "I like to read books on rainy days. A cup of tea and a good "
        "story make the afternoon feel calm and slow.",
        "She walked to the market to buy fresh bread and milk. The "
        "streets were quiet and the morning air felt cool and clean.",
        "My dog loves to run in the garden. He chases the ball until "
        "he is tired and then sleeps under the shade of the tree.",
        "We went to the beach last summer. The waves were gentle and "
        "the sand was warm beneath our feet as the sun began to set.",
    ],
    "medium": [
        "Technology has changed the way people communicate, work, and "
        "learn. With a single device, someone can access information "
        "that once required hours in a library to find.",
        "The chef carefully measured each ingredient before adding it "
        "to the simmering pot, knowing that even a small mistake could "
        "change the flavor of the entire dish.",
        "Climate patterns across the region have shifted noticeably "
        "over the past decade, prompting farmers to reconsider which "
        "crops will thrive in the years ahead.",
        "Despite the heavy traffic, she managed to arrive at the "
        "interview ten minutes early, giving herself time to review "
        "her notes one last time before walking in.",
        "The museum's newest exhibit explores the history of ancient "
        "trade routes, showing how goods, ideas, and cultures moved "
        "across continents long before modern transportation existed.",
    ],
    "hard": [
        "Quantum computing leverages the principles of superposition "
        "and entanglement to perform certain calculations exponentially "
        "faster than classical computers, though practical, "
        "fault-tolerant systems remain an active area of research.",
        "The jurisdiction's regulatory framework, ostensibly designed "
        "to encourage innovation, has instead created a labyrinth of "
        "compliance requirements that smaller enterprises struggle to "
        "navigate without specialized legal counsel.",
        "Neuroplasticity refers to the brain's remarkable capacity to "
        "reorganize itself by forming new neural connections throughout "
        "life, a phenomenon that underlies both learning and recovery "
        "from injury.",
        "The philosopher argued that genuine autonomy requires not "
        "merely the absence of external coercion but also the presence "
        "of meaningful alternatives from which an individual can "
        "deliberately choose.",
        "Macroeconomic indicators, including inflation rates, "
        "unemployment figures, and consumer confidence indices, are "
        "often interpreted differently depending on the analytical "
        "framework an economist chooses to apply.",
    ],
}


# ---------------------------------------------------------------------------
# Database helpers
# ---------------------------------------------------------------------------
def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_exc=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    with sqlite3.connect(DB_PATH) as db:
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS results (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_name TEXT NOT NULL,
                wpm REAL NOT NULL,
                accuracy REAL NOT NULL,
                difficulty TEXT NOT NULL,
                duration_seconds INTEGER NOT NULL,
                correct_chars INTEGER NOT NULL,
                incorrect_chars INTEGER NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        db.commit()


# ---------------------------------------------------------------------------
# Routes: pages
# ---------------------------------------------------------------------------
@app.route("/")
def index():
    return render_template("index.html")


# ---------------------------------------------------------------------------
# Routes: API
# ---------------------------------------------------------------------------
@app.route("/api/text", methods=["GET"])
def get_random_text():
    difficulty = request.args.get("difficulty", "medium").lower()
    if difficulty not in TEXT_BANK:
        difficulty = "medium"
    passage = random.choice(TEXT_BANK[difficulty])
    return jsonify({"difficulty": difficulty, "text": passage})


@app.route("/api/results", methods=["POST"])
def submit_result():
    data = request.get_json(silent=True) or {}

    required = ["player_name", "wpm", "accuracy", "difficulty",
                "duration_seconds", "correct_chars", "incorrect_chars"]
    missing = [field for field in required if field not in data]
    if missing:
        return jsonify({"error": f"Missing fields: {', '.join(missing)}"}), 400

    player_name = str(data["player_name"]).strip()[:40] or "Anonymous"

    try:
        wpm = round(float(data["wpm"]), 2)
        accuracy = round(float(data["accuracy"]), 2)
        duration_seconds = int(data["duration_seconds"])
        correct_chars = int(data["correct_chars"])
        incorrect_chars = int(data["incorrect_chars"])
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid numeric field"}), 400

    difficulty = str(data["difficulty"]).lower()
    if difficulty not in TEXT_BANK:
        difficulty = "medium"

    db = get_db()
    db.execute(
        """
        INSERT INTO results
            (player_name, wpm, accuracy, difficulty, duration_seconds,
             correct_chars, incorrect_chars, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            player_name, wpm, accuracy, difficulty, duration_seconds,
            correct_chars, incorrect_chars, datetime.utcnow().isoformat(timespec="seconds"),
        ),
    )
    db.commit()
    return jsonify({"message": "Result saved", "wpm": wpm, "accuracy": accuracy}), 201


@app.route("/api/leaderboard", methods=["GET"])
def leaderboard():
    difficulty = request.args.get("difficulty")
    limit = min(int(request.args.get("limit", 10)), 50)

    db = get_db()
    if difficulty and difficulty in TEXT_BANK:
        rows = db.execute(
            """
            SELECT player_name, wpm, accuracy, difficulty, created_at
            FROM results WHERE difficulty = ?
            ORDER BY wpm DESC, accuracy DESC LIMIT ?
            """,
            (difficulty, limit),
        ).fetchall()
    else:
        rows = db.execute(
            """
            SELECT player_name, wpm, accuracy, difficulty, created_at
            FROM results ORDER BY wpm DESC, accuracy DESC LIMIT ?
            """,
            (limit,),
        ).fetchall()

    return jsonify([dict(row) for row in rows])


@app.route("/api/history", methods=["GET"])
def history():
    player_name = request.args.get("player_name", "").strip()
    if not player_name:
        return jsonify([])

    db = get_db()
    rows = db.execute(
        """
        SELECT wpm, accuracy, difficulty, duration_seconds, created_at
        FROM results WHERE player_name = ?
        ORDER BY created_at DESC LIMIT 20
        """,
        (player_name,),
    ).fetchall()
    return jsonify([dict(row) for row in rows])


if __name__ == "__main__":
    init_db()
    app.run(debug=True)