import os

class Config:
    SECRET_KEY = os.environ.get('SECRET_KEY') or 'growth-notes-secret-change-me'
    JWT_SECRET = os.environ.get('JWT_SECRET') or 'jwt-secret-change-me'
    # 管理员密码明文（仅演示，实际可改为环境变量 + 哈希）
    ADMIN_PASSWORD = 'your_password_here'   # 务必修改
    # 图片上传目标目录（相对于 backend 文件夹的上级 frontend/images）
    IMAGE_UPLOAD_FOLDER = os.path.join(os.path.dirname(__file__), '..', 'frontend', 'images')
    ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'}
    FRONTEND_BASE_URL = os.environ.get('FRONTEND_URL', 'http://localhost:8080')  # 开发时用本地端口