"""
Celery 异步任务简化配置
"""

import logging

from celery import Celery
from celery.schedules import crontab
from celery.signals import after_setup_logger, after_setup_task_logger

from app.core.config import settings
from app.core.log_sanitizer import (
    add_sanitizing_filter,
    install_loguru_sanitization,
)


install_loguru_sanitization()


def _configure_worker_logging(
    logger: logging.Logger,
    **_: object,
) -> None:
    """Augment Celery's configured handlers without replacing their routing."""
    add_sanitizing_filter(logger)


after_setup_logger.connect(_configure_worker_logging, weak=False)
after_setup_task_logger.connect(_configure_worker_logging, weak=False)


# 创建 Celery 应用实例
celery_app = Celery(
    "wangsh",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
)

# 基础 Celery 配置
celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="Asia/Shanghai",
    enable_utc=True,
    broker_connection_retry_on_startup=True,
    task_soft_time_limit=300,   # 5 分钟软超时
    task_time_limit=600,        # 10 分钟硬超时
    include=[
        "app.tasks.typst_compile",
        "app.tasks.pythonlab",
        "app.tasks.informatics_sync",
        "app.tasks.classroom",
        "app.tasks.data_archiving",
        "app.tasks.agent_analysis",  # 深度分析异步任务
    ],
    task_routes={
        "app.tasks.typst_compile.compile_typst_note": {"queue": "typst"},
        "app.tasks.informatics_sync.sync_informatics_from_github": {"queue": "typst"},
        "app.tasks.classroom.analyze_ended_classroom_activity": {"queue": "celery"},
    },
    beat_schedule={
        # 每 5 分钟清理孤儿容器（无对应 Redis 会话的 Docker 容器）
        "pythonlab-cleanup-orphans": {
            "task": "app.tasks.pythonlab.cleanup_orphans",
            "schedule": int(getattr(settings, "PYTHONLAB_ORPHAN_CLEANUP_INTERVAL_SECONDS", 300) or 300),
        },
        # 每 2 分钟清理过期/僵尸会话
        "pythonlab-cleanup-stale-sessions": {
            "task": "app.tasks.pythonlab.cleanup_stale_sessions",
            "schedule": 120.0,
        },
        # 每小时检查一次 GitHub 同步开关与间隔，并回收超期软删除笔记
        "informatics-github-sync-hourly": {
            "task": "app.tasks.informatics_sync.sync_informatics_from_github",
            "schedule": 3600.0,
            "kwargs": {"trigger_type": "schedule"},
        },
        # 每周日凌晨 2 点归档 90 天前的对话记录
        "archive-old-conversations": {
            "task": "app.tasks.data_archiving.archive_old_conversations",
            "schedule": crontab(day_of_week="sunday", hour=2, minute=0),
            "args": (90,),
        },
        # 每月 1 号凌晨 3 点归档 180 天前的分析记录
        "archive-old-analyses": {
            "task": "app.tasks.data_archiving.archive_old_analyses",
            "schedule": crontab(day_of_month="1", hour=3, minute=0),
            "args": (180,),
        },
    },
)
