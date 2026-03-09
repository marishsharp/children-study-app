from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()

class Topic(BaseModel):
    topic: str

@app.get("/")
def read_root():
    return {"message": "Children Study Tool API running"}

@app.post("/generate-story")
def generate_story(data: Topic):
    return {
        "story": f"Once upon a time there was a child learning about {data.topic}. It was a fun adventure full of curiosity and discovery."
    }

@app.post("/quiz")
def generate_quiz(data: Topic):
    return {
        "question": f"What is one important fact about {data.topic}?",
        "options": ["Option A", "Option B", "Option C", "Option D"]
    }

@app.post("/explain-topic")
def explain_topic(data: Topic):
    return {
        "explanation": f"{data.topic} is an interesting subject. It can be understood in a simple way by learning step by step."
    }

@app.post("/chat-tutor")
def chat_tutor(data: Topic):
    return {
        "response": f"Great question! Let’s learn about {data.topic} together in a simple way."
    }

from fastapi import Body
import os
import requests

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

@app.post("/api/tutor")
async def ai_tutor(question: str = Body(...)):
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key={GEMINI_API_KEY}"

    payload = {
        "contents": [
            {
                "parts": [{"text": f"Explain this to a school student simply: {question}"}]
            }
        ]
    }

    res = requests.post(url, json=payload)
    data = res.json()

    answer = data["candidates"][0]["content"]["parts"][0]["text"]
    return {"answer": answer}