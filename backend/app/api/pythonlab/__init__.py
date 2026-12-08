from fastapi import APIRouter

from app.api.pythonlab.flow import router as flow_router

router = APIRouter()

router.include_router(flow_router, tags=["pythonlab"])
