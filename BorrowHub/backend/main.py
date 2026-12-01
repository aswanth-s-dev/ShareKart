from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy import text, func
from sqlalchemy.orm import Session
import jwt

import models
import schemas
import security
from database import engine, Base, get_db

Base.metadata.create_all(bind=engine)

app = FastAPI(swagger_ui_parameters={"persistAuthorization": True})

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5500",
     "http://localhost:5500", 
     "https://borrowhub-1-pqsc.onrender.com"],
    allow_methods=["*"],
    allow_headers=["*"],
)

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

@app.post("/auth/register", response_model=schemas.UserOut, status_code=201)
def register(user: schemas.UserCreate, db: Session = Depends(get_db)):
    email = user.email.lower()

    existing = db.query(models.User).filter(models.User.email == email).first()
    if existing:
        raise HTTPException(status_code=409, detail="Email already registered")

    new_user = models.User(
        name=user.name.strip(),
        email=email,
        password_hash=security.hash_password(user.password),
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user

@app.post("/auth/login", response_model=schemas.Token)
def login(data: schemas.LoginRequest, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == data.email.lower()).first()
    if not user or not security.verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return {"access_token": security.create_access_token(user.id), "token_type": "bearer"}

bearer = HTTPBearer()

def get_current_user(creds: HTTPAuthorizationCredentials = Depends(bearer),
                     db: Session = Depends(get_db)):
    try:
        payload = jwt.decode(creds.credentials, security.SECRET_KEY,
                             algorithms=[security.ALGORITHM])
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = db.get(models.User, user_id)
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user

def post_to_dict(p):
    return {
        "id": p.id,
        "kind": p.kind,
        "title": p.title,
        "description": p.description,
        "terms": p.terms,
        "price": float(p.price) if p.price is not None else None,
        "status": p.status,
        "created_at": p.created_at,
        "author_name": p.author.name,
    }

@app.post("/posts", response_model=schemas.PostOut, status_code=201)
def create_post(data: schemas.PostCreate,
                db: Session = Depends(get_db),
                current_user: models.User = Depends(get_current_user)):
    if data.terms == "rent" and data.price is None:
        raise HTTPException(status_code=422, detail="Rentals need a price")

    post = models.Post(
        author_id=current_user.id,
        kind="offer",
        terms=data.terms,
        title=data.title.strip(),
        description=data.description,
        price=data.price if data.terms == "rent" else None,
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    return post_to_dict(post)

@app.get("/posts", response_model=list[schemas.PostOut])
def list_posts(terms: str | None = None,
               q: str | None = None,
               db: Session = Depends(get_db),
               current_user: models.User = Depends(get_current_user)):
    query = db.query(models.Post).filter(
        models.Post.community_id.is_(None),
        models.Post.status == "open",
    )
    if terms:
        query = query.filter(models.Post.terms == terms)
    if q:
        query = query.filter(models.Post.title.ilike(f"%{q}%"))

    posts = query.order_by(models.Post.created_at.desc()).limit(50).all()
    return [post_to_dict(p) for p in posts]

@app.get("/me", response_model=schemas.UserOut)
def me(current_user: models.User = Depends(get_current_user)):
    return current_user

def community_to_dict(c, member_count, my_status, my_role):
    return {
        "id": c.id,
        "name": c.name,
        "kind": c.kind,
        "description": c.description,
        "join_mode": c.join_mode,
        "member_count": member_count,
        "my_status": my_status,
        "my_role": my_role,
    }

@app.post("/communities", response_model=schemas.CommunityOut, status_code=201)
def create_community(data: schemas.CommunityCreate,
                     db: Session = Depends(get_db),
                     current_user: models.User = Depends(get_current_user)):
    name = data.name.strip()

    exists = db.query(models.Community).filter(
        func.lower(models.Community.name) == name.lower()
    ).first()
    if exists:
        raise HTTPException(status_code=409, detail="A community with this name already exists")

    community = models.Community(
        name=name,
        kind=data.kind,
        description=data.description,
        join_mode=data.join_mode,
    )
    db.add(community)
    db.flush()

    db.add(models.CommunityMember(
        user_id=current_user.id,
        community_id=community.id,
        role="admin",
        status="active",
    ))
    db.commit()
    db.refresh(community)
    return community_to_dict(community, 1, "active", "admin")

@app.get("/communities", response_model=list[schemas.CommunityOut])
def list_communities(q: str | None = None,
                     mine: bool = False,
                     db: Session = Depends(get_db),
                     current_user: models.User = Depends(get_current_user)):
    query = db.query(models.Community)
    if q:
        query = query.filter(models.Community.name.ilike(f"%{q}%"))
    communities = query.order_by(models.Community.name).limit(50).all()

    result = []
    for c in communities:
        member_count = db.query(models.CommunityMember).filter(
            models.CommunityMember.community_id == c.id,
            models.CommunityMember.status == "active",
        ).count()

        my_row = db.query(models.CommunityMember).filter(
            models.CommunityMember.community_id == c.id,
            models.CommunityMember.user_id == current_user.id,
        ).first()

        result.append(community_to_dict(
            c,
            member_count,
            my_row.status if my_row else None,
            my_row.role if my_row else None,
        ))

    if mine:
        result = [r for r in result if r["my_status"] == "active"]

    return result


# ---------------------------------------------------------
# Membership helpers: "is this person in the community?"
# ---------------------------------------------------------

def get_membership(db, user_id, community_id):
    return db.query(models.CommunityMember).filter(
        models.CommunityMember.user_id == user_id,
        models.CommunityMember.community_id == community_id,
    ).first()


def require_active_member(db, user, community_id):
    m = get_membership(db, user.id, community_id)
    if not m or m.status != "active":
        raise HTTPException(status_code=403, detail="Join this community first")
    return m


def require_admin(db, user, community_id):
    m = require_active_member(db, user, community_id)
    if m.role != "admin":
        raise HTTPException(status_code=403, detail="Admins only")
    return m


# ---------------------------------------------------------
# Join a community (instantly, or as a pending request)
# ---------------------------------------------------------

@app.post("/communities/{community_id}/join")
def join_community(community_id: int,
                   db: Session = Depends(get_db),
                   current_user: models.User = Depends(get_current_user)):
    community = db.get(models.Community, community_id)
    if not community:
        raise HTTPException(status_code=404, detail="Community not found")
    if get_membership(db, current_user.id, community_id):
        raise HTTPException(status_code=409, detail="You already joined or requested this community")

    status = "active" if community.join_mode == "open" else "pending"
    db.add(models.CommunityMember(
        user_id=current_user.id, community_id=community_id,
        role="member", status=status))
    db.commit()
    return {"status": status}


# ---------------------------------------------------------
# Admin: see and decide join requests
# ---------------------------------------------------------

@app.get("/communities/{community_id}/requests")
def list_join_requests(community_id: int,
                       db: Session = Depends(get_db),
                       current_user: models.User = Depends(get_current_user)):
    require_admin(db, current_user, community_id)
    rows = (db.query(models.CommunityMember, models.User)
              .join(models.User, models.User.id == models.CommunityMember.user_id)
              .filter(models.CommunityMember.community_id == community_id,
                      models.CommunityMember.status == "pending")
              .all())
    return [{"user_id": u.id, "name": u.name, "email": u.email} for m, u in rows]


@app.patch("/communities/{community_id}/requests/{user_id}")
def decide_join_request(community_id: int, user_id: int,
                        data: schemas.RequestDecision,
                        db: Session = Depends(get_db),
                        current_user: models.User = Depends(get_current_user)):
    require_admin(db, current_user, community_id)
    row = get_membership(db, user_id, community_id)
    if not row or row.status != "pending":
        raise HTTPException(status_code=404, detail="No pending request from this user")

    if data.action == "approve":
        row.status = "active"
    else:
        db.delete(row)
    db.commit()
    return {"result": data.action}


# ---------------------------------------------------------
# Posts inside a community (members only)
# ---------------------------------------------------------

@app.post("/communities/{community_id}/posts", response_model=schemas.PostOut, status_code=201)
def create_community_post(community_id: int,
                          data: schemas.CommunityPostCreate,
                          db: Session = Depends(get_db),
                          current_user: models.User = Depends(get_current_user)):
    require_active_member(db, current_user, community_id)

    if data.kind == "offer" and data.terms is None:
        raise HTTPException(status_code=422, detail="Offers need terms: lend, rent or giveaway")
    if data.kind == "offer" and data.terms == "rent" and data.price is None:
        raise HTTPException(status_code=422, detail="Rentals need a price")

    post = models.Post(
        author_id=current_user.id,
        community_id=community_id,
        kind=data.kind,
        terms=data.terms if data.kind == "offer" else None,
        title=data.title.strip(),
        description=data.description,
        price=data.price if data.terms == "rent" else None,
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    return post_to_dict(post)


@app.get("/communities/{community_id}/posts", response_model=list[schemas.PostOut])
def list_community_posts(community_id: int,
                         kind: str | None = None,
                         db: Session = Depends(get_db),
                         current_user: models.User = Depends(get_current_user)):
    require_active_member(db, current_user, community_id)
    query = db.query(models.Post).filter(
        models.Post.community_id == community_id,
        models.Post.status == "open",
    )
    if kind:
        query = query.filter(models.Post.kind == kind)
    posts = query.order_by(models.Post.created_at.desc()).limit(50).all()
    return [post_to_dict(p) for p in posts]
