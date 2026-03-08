from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Literal, Dict
import uuid
from datetime import datetime, timezone, timedelta
import requests
import json


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

app = FastAPI(title="Smart Study Companion API")
api_router = APIRouter(prefix="/api")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def now_iso() -> str:
    return utc_now().isoformat()


def parse_iso(value: str) -> datetime:
    normalized = value.replace("Z", "+00:00")
    parsed = datetime.fromisoformat(normalized)
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def parse_json_from_text(raw_text: str) -> Optional[Dict]:
    try:
        return json.loads(raw_text)
    except json.JSONDecodeError:
        start = raw_text.find("{")
        end = raw_text.rfind("}")
        if start != -1 and end != -1 and end > start:
            try:
                return json.loads(raw_text[start : end + 1])
            except json.JSONDecodeError:
                return None
    return None


def get_gemini_response(prompt: str, temperature: float = 0.2) -> str:
    api_key = os.getenv("GEMINI_API_KEY")
    model = os.getenv("GEMINI_MODEL", "gemini-1.5-flash")

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is missing. Add it in backend/.env for live AI features.",
        )

    endpoint = (
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        f"?key={api_key}"
    )

    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": temperature},
    }

    response = requests.post(endpoint, json=payload, timeout=35)
    if response.status_code >= 400:
        raise HTTPException(
            status_code=502,
            detail=f"Gemini request failed: {response.text[:200]}",
        )

    body = response.json()
    candidates = body.get("candidates", [])
    if not candidates:
        raise HTTPException(status_code=502, detail="Gemini returned no candidates")

    parts = candidates[0].get("content", {}).get("parts", [])
    text_parts = [part.get("text", "") for part in parts if part.get("text")]
    if not text_parts:
        raise HTTPException(status_code=502, detail="Gemini returned empty text")
    return "\n".join(text_parts).strip()


async def fetch_user(user_id: str) -> dict:
    user = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def compute_badges(points: int, streak: int, focus_minutes_total: int) -> List[str]:
    badges: List[str] = []
    if points >= 50:
        badges.append("Starter Scholar")
    if points >= 150:
        badges.append("Planner Pro")
    if streak >= 7:
        badges.append("Streak Star")
    if focus_minutes_total >= 300:
        badges.append("Focus Finisher")
    return badges


async def apply_user_progress(
    user_id: str,
    points_delta: int = 0,
    focus_delta: int = 0,
) -> dict:
    user = await fetch_user(user_id)
    today = utc_now().date()
    last_active_raw = user.get("last_active_date")

    current_streak = user.get("streak", 0)
    if last_active_raw:
        last_date = parse_iso(last_active_raw).date()
        if last_date == today:
            new_streak = current_streak
        elif last_date == today - timedelta(days=1):
            new_streak = current_streak + 1
        else:
            new_streak = 1
    else:
        new_streak = 1

    new_points = max(0, user.get("points", 0) + points_delta)
    new_focus_total = max(0, user.get("focus_minutes_total", 0) + focus_delta)

    badges = sorted(
        set(user.get("badges", []) + compute_badges(new_points, new_streak, new_focus_total))
    )

    update_doc = {
        "points": new_points,
        "streak": new_streak,
        "focus_minutes_total": new_focus_total,
        "last_active_date": datetime.combine(today, datetime.min.time(), tzinfo=timezone.utc).isoformat(),
        "badges": badges,
    }
    await db.users.update_one({"id": user_id}, {"$set": update_doc})

    return {
        "points": new_points,
        "streak": new_streak,
        "focus_minutes_total": new_focus_total,
        "badges": badges,
    }


class OnboardingInput(BaseModel):
    student_name: str = Field(min_length=2, max_length=60)
    grade_level: str = Field(min_length=1, max_length=25)
    parent_name: Optional[str] = Field(default=None, max_length=60)


class UserProfile(BaseModel):
    id: str
    student_name: str
    grade_level: str
    parent_name: Optional[str] = None
    points: int
    streak: int
    focus_minutes_total: int
    badges: List[str]
    created_at: str


class SubjectCreate(BaseModel):
    user_id: str
    name: str = Field(min_length=2, max_length=80)
    exam_date: str
    color: str = "#7C3AED"


class Subject(BaseModel):
    id: str
    user_id: str
    name: str
    exam_date: str
    color: str
    created_at: str


class ChapterCreate(BaseModel):
    user_id: str
    subject_id: str
    title: str = Field(min_length=2, max_length=120)
    total_units: int = Field(ge=1, le=50)


class Chapter(BaseModel):
    id: str
    user_id: str
    subject_id: str
    title: str
    total_units: int
    completed_units: int
    difficulty_level: int
    created_at: str


class ScheduleGenerateInput(BaseModel):
    user_id: str
    daily_minutes: int = Field(default=90, ge=30, le=360)
    days: int = Field(default=14, ge=7, le=45)


class Task(BaseModel):
    id: str
    user_id: str
    subject_id: str
    chapter_id: str
    title: str
    planned_date: str
    estimated_minutes: int
    task_type: Literal["study", "revision"]
    status: Literal["pending", "completed"]
    revision_stage: int
    created_at: str
    completed_at: Optional[str] = None
    base_task_id: Optional[str] = None


class CompleteTaskInput(BaseModel):
    user_id: str


class FocusCompleteInput(BaseModel):
    user_id: str
    minutes: int = Field(ge=5, le=180)
    task_id: Optional[str] = None


class HabitCreate(BaseModel):
    user_id: str
    title: str = Field(min_length=2, max_length=80)


class Habit(BaseModel):
    id: str
    user_id: str
    title: str
    completed_dates: List[str]
    created_at: str


class HabitToggleInput(BaseModel):
    date: Optional[str] = None


class ExplainInput(BaseModel):
    topic: str = Field(min_length=2, max_length=120)
    grade_level: str = Field(min_length=1, max_length=25)


class RevisionRequest(BaseModel):
    user_id: str


@api_router.get("/")
async def root():
    return {"message": "Smart Study Companion API"}


@api_router.post("/onboarding", response_model=UserProfile)
async def onboarding(payload: OnboardingInput):
    profile = {
        "id": str(uuid.uuid4()),
        "student_name": payload.student_name,
        "grade_level": payload.grade_level,
        "parent_name": payload.parent_name,
        "points": 0,
        "streak": 0,
        "focus_minutes_total": 0,
        "badges": [],
        "created_at": now_iso(),
        "last_active_date": None,
    }
    await db.users.insert_one(profile.copy())
    response_profile = {k: v for k, v in profile.items() if k != "last_active_date"}
    return UserProfile(**response_profile)


@api_router.get("/users/{user_id}", response_model=UserProfile)
async def get_user(user_id: str):
    user = await fetch_user(user_id)
    response_profile = {k: v for k, v in user.items() if k != "last_active_date"}
    return UserProfile(**response_profile)


@api_router.post("/subjects", response_model=Subject)
async def create_subject(payload: SubjectCreate):
    await fetch_user(payload.user_id)
    subject = {
        "id": str(uuid.uuid4()),
        "user_id": payload.user_id,
        "name": payload.name.strip(),
        "exam_date": payload.exam_date,
        "color": payload.color,
        "created_at": now_iso(),
    }
    await db.subjects.insert_one(subject.copy())
    return Subject(**subject)


@api_router.get("/subjects/{user_id}", response_model=List[Subject])
async def list_subjects(user_id: str):
    await fetch_user(user_id)
    items = await db.subjects.find({"user_id": user_id}, {"_id": 0}).to_list(500)
    return [Subject(**item) for item in items]


@api_router.post("/chapters", response_model=Chapter)
async def create_chapter(payload: ChapterCreate):
    await fetch_user(payload.user_id)
    subject = await db.subjects.find_one(
        {"id": payload.subject_id, "user_id": payload.user_id}, {"_id": 0}
    )
    if not subject:
        raise HTTPException(status_code=404, detail="Subject not found")

    chapter = {
        "id": str(uuid.uuid4()),
        "user_id": payload.user_id,
        "subject_id": payload.subject_id,
        "title": payload.title.strip(),
        "total_units": payload.total_units,
        "completed_units": 0,
        "difficulty_level": 3,
        "created_at": now_iso(),
    }
    await db.chapters.insert_one(chapter.copy())
    return Chapter(**chapter)


@api_router.get("/chapters/{user_id}", response_model=List[Chapter])
async def list_chapters(user_id: str):
    await fetch_user(user_id)
    items = await db.chapters.find({"user_id": user_id}, {"_id": 0}).to_list(2000)
    return [Chapter(**item) for item in items]


@api_router.post("/schedule/generate")
async def generate_schedule(payload: ScheduleGenerateInput):
    user = await fetch_user(payload.user_id)
    subjects = await db.subjects.find({"user_id": payload.user_id}, {"_id": 0}).to_list(100)
    chapters = await db.chapters.find({"user_id": payload.user_id}, {"_id": 0}).to_list(2000)

    if not subjects or not chapters:
        raise HTTPException(
            status_code=400,
            detail="Add at least one subject and chapter before generating a schedule.",
        )

    chapter_difficulty = {chapter["id"]: chapter.get("difficulty_level", 3) for chapter in chapters}

    try:
        prompt = (
            "You are an education planning assistant. Rate chapter difficulty from 1 to 5. "
            "Return strict JSON only as object: {\"ratings\":[{\"chapter_id\":\"...\",\"difficulty\":3}]}.\n"
            f"Student grade: {user['grade_level']}\n"
            f"Chapters: {json.dumps([{ 'chapter_id': c['id'], 'title': c['title'], 'total_units': c['total_units'] } for c in chapters])}"
        )
        raw = get_gemini_response(prompt)
        parsed = parse_json_from_text(raw)
        if parsed and isinstance(parsed.get("ratings"), list):
            for item in parsed["ratings"]:
                cid = item.get("chapter_id")
                diff = int(item.get("difficulty", 3))
                diff = max(1, min(5, diff))
                if cid in chapter_difficulty:
                    chapter_difficulty[cid] = diff
    except HTTPException:
        pass

    for chapter_id, diff in chapter_difficulty.items():
        await db.chapters.update_one(
            {"id": chapter_id, "user_id": payload.user_id},
            {"$set": {"difficulty_level": diff}},
        )

    chapter_map = {chapter["id"]: chapter for chapter in chapters}
    subject_map = {subject["id"]: subject for subject in subjects}
    today = utc_now().date()
    date_slots = [today + timedelta(days=offset) for offset in range(payload.days)]
    slot_usage = {slot.isoformat(): 0 for slot in date_slots}

    def days_until_exam(subject_id: str) -> int:
        exam_date_raw = subject_map[subject_id]["exam_date"]
        exam_date = parse_iso(exam_date_raw).date()
        return max((exam_date - today).days, 1)

    task_candidates = []
    for chapter in chapters:
        remaining_units = max(chapter["total_units"] - chapter["completed_units"], 1)
        difficulty = chapter_difficulty.get(chapter["id"], 3)
        if difficulty <= 2:
            duration = 25
        elif difficulty == 3:
            duration = 35
        else:
            duration = 45

        for unit_index in range(remaining_units):
            task_candidates.append(
                {
                    "subject_id": chapter["subject_id"],
                    "chapter_id": chapter["id"],
                    "title": f"{chapter['title']} - Part {unit_index + 1}",
                    "estimated_minutes": duration,
                    "priority": (days_until_exam(chapter["subject_id"]) * 10) - difficulty,
                }
            )

    task_candidates.sort(key=lambda item: item["priority"])

    await db.tasks.delete_many({"user_id": payload.user_id, "status": "pending"})

    tasks_to_insert: List[dict] = []
    for candidate in task_candidates:
        chosen_slot = min(slot_usage, key=lambda key: slot_usage[key])
        if slot_usage[chosen_slot] + candidate["estimated_minutes"] > payload.daily_minutes:
            available = [k for k, v in slot_usage.items() if v + candidate["estimated_minutes"] <= payload.daily_minutes]
            if available:
                chosen_slot = available[0]

        slot_usage[chosen_slot] += candidate["estimated_minutes"]

        task = {
            "id": str(uuid.uuid4()),
            "user_id": payload.user_id,
            "subject_id": candidate["subject_id"],
            "chapter_id": candidate["chapter_id"],
            "title": candidate["title"],
            "planned_date": chosen_slot,
            "estimated_minutes": candidate["estimated_minutes"],
            "task_type": "study",
            "status": "pending",
            "revision_stage": 0,
            "created_at": now_iso(),
            "base_task_id": None,
            "completed_at": None,
        }
        tasks_to_insert.append(task)

    if tasks_to_insert:
        await db.tasks.insert_many([task.copy() for task in tasks_to_insert])

    return {
        "summary": {
            "student": user["student_name"],
            "total_tasks": len(tasks_to_insert),
            "planning_days": payload.days,
            "daily_minutes": payload.daily_minutes,
        },
        "tasks": [
            {
                **task,
                "subject_name": subject_map[task["subject_id"]]["name"],
                "chapter_name": chapter_map[task["chapter_id"]]["title"],
            }
            for task in tasks_to_insert
        ],
    }


@api_router.get("/tasks/daily/{user_id}")
async def get_daily_tasks(user_id: str, date: Optional[str] = None):
    await fetch_user(user_id)
    target_date = date or utc_now().date().isoformat()
    query = {"user_id": user_id, "planned_date": target_date}
    tasks = await db.tasks.find(query, {"_id": 0}).to_list(500)

    subjects = await db.subjects.find({"user_id": user_id}, {"_id": 0}).to_list(200)
    subject_map = {s["id"]: s["name"] for s in subjects}

    return [
        {
            **task,
            "subject_name": subject_map.get(task["subject_id"], "Unknown Subject"),
        }
        for task in tasks
    ]


@api_router.post("/tasks/{task_id}/complete")
async def complete_task(task_id: str, payload: CompleteTaskInput):
    task = await db.tasks.find_one(
        {"id": task_id, "user_id": payload.user_id},
        {"_id": 0},
    )
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if task["status"] == "completed":
        return {"message": "Task already completed"}

    completed_at = now_iso()
    await db.tasks.update_one(
        {"id": task_id, "user_id": payload.user_id},
        {"$set": {"status": "completed", "completed_at": completed_at}},
    )

    await db.chapters.update_one(
        {"id": task["chapter_id"], "user_id": payload.user_id},
        {"$inc": {"completed_units": 1}},
    )

    gamification = await apply_user_progress(payload.user_id, points_delta=12)
    return {"message": "Task completed", "gamification": gamification}


@api_router.post("/focus/complete")
async def complete_focus_session(payload: FocusCompleteInput):
    await fetch_user(payload.user_id)

    session = {
        "id": str(uuid.uuid4()),
        "user_id": payload.user_id,
        "task_id": payload.task_id,
        "minutes": payload.minutes,
        "completed_at": now_iso(),
    }
    await db.focus_sessions.insert_one(session.copy())

    points_gain = max(5, payload.minutes // 5)
    gamification = await apply_user_progress(
        payload.user_id,
        points_delta=points_gain,
        focus_delta=payload.minutes,
    )
    return {"message": "Focus session saved", "gamification": gamification}


@api_router.post("/habits", response_model=Habit)
async def create_habit(payload: HabitCreate):
    await fetch_user(payload.user_id)
    habit = {
        "id": str(uuid.uuid4()),
        "user_id": payload.user_id,
        "title": payload.title,
        "completed_dates": [],
        "created_at": now_iso(),
    }
    await db.habits.insert_one(habit.copy())
    return Habit(**habit)


@api_router.get("/habits/{user_id}", response_model=List[Habit])
async def list_habits(user_id: str):
    await fetch_user(user_id)
    habits = await db.habits.find({"user_id": user_id}, {"_id": 0}).to_list(200)
    return [Habit(**habit) for habit in habits]


@api_router.post("/habits/{habit_id}/toggle")
async def toggle_habit(habit_id: str, payload: HabitToggleInput):
    habit = await db.habits.find_one({"id": habit_id}, {"_id": 0})
    if not habit:
        raise HTTPException(status_code=404, detail="Habit not found")

    date_key = payload.date or utc_now().date().isoformat()
    completed_dates = habit.get("completed_dates", [])

    if date_key in completed_dates:
        completed_dates = [d for d in completed_dates if d != date_key]
    else:
        completed_dates = completed_dates + [date_key]

    await db.habits.update_one(
        {"id": habit_id},
        {"$set": {"completed_dates": completed_dates}},
    )

    return {"id": habit_id, "completed_dates": completed_dates}


@api_router.get("/rewards/{user_id}")
async def get_rewards(user_id: str):
    user = await fetch_user(user_id)
    return {
        "points": user.get("points", 0),
        "streak": user.get("streak", 0),
        "badges": user.get("badges", []),
        "focus_minutes_total": user.get("focus_minutes_total", 0),
    }


@api_router.get("/progress/{user_id}")
async def get_progress(user_id: str):
    await fetch_user(user_id)
    tasks = await db.tasks.find({"user_id": user_id}, {"_id": 0}).to_list(5000)
    subjects = await db.subjects.find({"user_id": user_id}, {"_id": 0}).to_list(200)
    chapters = await db.chapters.find({"user_id": user_id}, {"_id": 0}).to_list(2000)

    total_tasks = len(tasks)
    completed_tasks = len([task for task in tasks if task["status"] == "completed"])
    completion_rate = round((completed_tasks / total_tasks) * 100, 2) if total_tasks else 0

    subject_stats = []
    weak_subjects = []
    for subject in subjects:
        subject_tasks = [task for task in tasks if task["subject_id"] == subject["id"]]
        done = len([task for task in subject_tasks if task["status"] == "completed"])
        total = len(subject_tasks)
        rate = round((done / total) * 100, 2) if total else 0
        stat = {
            "subject_id": subject["id"],
            "subject_name": subject["name"],
            "completion_rate": rate,
            "done_tasks": done,
            "total_tasks": total,
        }
        subject_stats.append(stat)
        if rate < 50 and total > 0:
            weak_subjects.append(subject["name"])

    chapter_progress = []
    for chapter in chapters:
        chapter_progress.append(
            {
                "chapter_id": chapter["id"],
                "chapter_title": chapter["title"],
                "subject_id": chapter["subject_id"],
                "completed_units": min(chapter["completed_units"], chapter["total_units"]),
                "total_units": chapter["total_units"],
                "difficulty_level": chapter.get("difficulty_level", 3),
            }
        )

    return {
        "overall": {
            "total_tasks": total_tasks,
            "completed_tasks": completed_tasks,
            "completion_rate": completion_rate,
        },
        "subject_stats": subject_stats,
        "chapter_progress": chapter_progress,
        "weak_subjects": weak_subjects,
    }


@api_router.post("/revision/suggest")
async def suggest_revision(payload: RevisionRequest):
    await fetch_user(payload.user_id)
    completed_tasks = await db.tasks.find(
        {"user_id": payload.user_id, "status": "completed", "task_type": "study"},
        {"_id": 0},
    ).to_list(1000)

    if not completed_tasks:
        return {"suggestions": [], "message": "Complete some study tasks first for revision suggestions."}

    today = utc_now().date()
    revision_intervals = [1, 3, 7]
    created_tasks = []

    for task in completed_tasks:
        if not task.get("completed_at"):
            continue
        completed_date = parse_iso(task["completed_at"]).date()
        for stage, days_after in enumerate(revision_intervals, start=1):
            due_date = completed_date + timedelta(days=days_after)
            if due_date < today:
                continue
            if due_date > today + timedelta(days=10):
                continue

            existing = await db.tasks.find_one(
                {
                    "user_id": payload.user_id,
                    "task_type": "revision",
                    "base_task_id": task["id"],
                    "revision_stage": stage,
                },
                {"_id": 0},
            )
            if existing:
                continue

            revision_task = {
                "id": str(uuid.uuid4()),
                "user_id": payload.user_id,
                "subject_id": task["subject_id"],
                "chapter_id": task["chapter_id"],
                "title": f"Revision {stage}: {task['title']}",
                "planned_date": due_date.isoformat(),
                "estimated_minutes": max(15, task["estimated_minutes"] // 2),
                "task_type": "revision",
                "status": "pending",
                "revision_stage": stage,
                "created_at": now_iso(),
                "base_task_id": task["id"],
                "completed_at": None,
            }
            created_tasks.append(revision_task)

    if created_tasks:
        await db.tasks.insert_many([task.copy() for task in created_tasks])

    subjects = await db.subjects.find({"user_id": payload.user_id}, {"_id": 0}).to_list(200)
    subject_map = {subject["id"]: subject["name"] for subject in subjects}

    suggestions = [
        {
            "task_id": task["id"],
            "title": task["title"],
            "planned_date": task["planned_date"],
            "subject_name": subject_map.get(task["subject_id"], "Unknown Subject"),
            "estimated_minutes": task["estimated_minutes"],
        }
        for task in created_tasks
    ]

    return {
        "suggestions": suggestions,
        "message": "Revision tasks generated using spaced repetition.",
    }


@api_router.post("/ai/explain")
async def explain_concept(payload: ExplainInput):
    prompt = (
        "Explain this topic for a student in simple language.\n"
        f"Topic: {payload.topic}\n"
        f"Grade level: {payload.grade_level}\n"
        "Respond in JSON only with keys: simple_explanation, key_points, memory_tip, quick_quiz."
    )

    try:
        raw = get_gemini_response(prompt, temperature=0.4)
        parsed = parse_json_from_text(raw)
        if parsed:
            return parsed
    except HTTPException:
        pass

    return {
        "simple_explanation": f"{payload.topic} can be understood by splitting it into small parts and practicing daily.",
        "key_points": [
            "Understand the definition clearly",
            "Practice one worked example",
            "Revise after 1 day, 3 days, and 7 days",
        ],
        "memory_tip": "Use a short keyword and connect it with a real-life example.",
        "quick_quiz": [
            f"What is the main idea of {payload.topic}?",
            f"Can you teach {payload.topic} in 2 lines to a friend?",
        ],
    }


@api_router.get("/parent/dashboard/{user_id}")
async def parent_dashboard(user_id: str):
    user = await fetch_user(user_id)
    progress = await get_progress(user_id)
    habits = await db.habits.find({"user_id": user_id}, {"_id": 0}).to_list(200)
    today_key = utc_now().date().isoformat()

    completed_habits_today = len(
        [habit for habit in habits if today_key in habit.get("completed_dates", [])]
    )

    return {
        "student_name": user["student_name"],
        "grade_level": user["grade_level"],
        "streak": user.get("streak", 0),
        "points": user.get("points", 0),
        "overall_completion_rate": progress["overall"]["completion_rate"],
        "weak_subjects": progress["weak_subjects"],
        "habits_completed_today": completed_habits_today,
        "total_habits": len(habits),
    }


@api_router.get("/system/architecture")
async def system_architecture():
    return {
        "frontend": "Expo React Native app with child-friendly dashboard, planner, focus timer, and parent summary",
        "backend": "FastAPI service handling planning, progress, habits, and AI endpoints",
        "database": "MongoDB collections: users, subjects, chapters, tasks, habits, focus_sessions",
        "ai_modules": [
            "Schedule generation",
            "Difficulty estimation",
            "Spaced repetition revision scheduler",
            "Concept explainer",
            "Weakness insights from progress",
        ],
        "flow": [
            "Student adds subjects and chapters",
            "AI estimates chapter difficulty and creates daily task plan",
            "Student completes focus sessions and tasks",
            "Progress engine updates rewards/streaks",
            "Revision scheduler prepares smart reminders",
            "Parent dashboard shows read-only summary",
        ],
    }


@api_router.get("/monthly/{user_id}")
async def monthly_progress(user_id: str):
    await fetch_user(user_id)
    today = utc_now().date()
    first_day = today.replace(day=1)

    tasks = await db.tasks.find({"user_id": user_id}, {"_id": 0}).to_list(5000)
    focus_sessions = await db.focus_sessions.find({"user_id": user_id}, {"_id": 0}).to_list(5000)

    weekly_breakdown = []
    for week_idx in range(4):
        week_start = first_day + timedelta(days=week_idx * 7)
        week_end = week_start + timedelta(days=6)
        done_count = len(
            [
                task
                for task in tasks
                if task.get("completed_at")
                and week_start <= parse_iso(task["completed_at"]).date() <= week_end
            ]
        )
        focus_minutes = sum(
            [
                session.get("minutes", 0)
                for session in focus_sessions
                if week_start <= parse_iso(session["completed_at"]).date() <= week_end
            ]
        )
        weekly_breakdown.append(
            {
                "label": f"Week {week_idx + 1}",
                "tasks_completed": done_count,
                "focus_minutes": focus_minutes,
            }
        )

    return {
        "month": today.strftime("%B %Y"),
        "weekly_breakdown": weekly_breakdown,
    }


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
