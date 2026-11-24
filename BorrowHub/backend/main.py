from sqlalchemy import text
from database import engine
from fastapi import FastAPI

app = FastAPI()

@app.get("/")
def home():
    return {"message": "BorrowHub is running"}

@app.get("/about")
def about():
    return {"name": "BorrowHub", "description": "Community item sharing"}
@app.get("/db-check")
def db_check():
    with engine.connect() as conn:
        result = conn.execute(text("SELECT 1"))
        return {"database": "connected", "result": result.scalar()}