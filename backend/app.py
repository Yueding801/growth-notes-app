from flask import Flask, request, jsonify, send_from_directory, abort
from flask_cors import CORS
import os
import uuid
import jwt
import datetime
import subprocess
from werkzeug.utils import secure_filename
from models import get_db, init_db
from config import Config

app = Flask(__name__)
CORS(app, supports_credentials=True)
app.config.from_object(Config)

# ------------------- 工具函数 -------------------

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in Config.ALLOWED_EXTENSIONS

def generate_slug(title):
    import re
    slug = re.sub(r'[^\w\s-]', '', title.lower())
    slug = re.sub(r'[\s]+', '-', slug)
    return slug[:80]  # 限制长度

def jwt_required(func):
    """管理员认证装饰器"""
    def wrapper(*args, **kwargs):
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': '缺少认证令牌'}), 401
        try:
            payload = jwt.decode(token, Config.JWT_SECRET, algorithms=['HS256'])
            if payload.get('role') != 'admin':
                raise ValueError('非管理员')
        except Exception as e:
            return jsonify({'error': '无效令牌'}), 401
        return func(*args, **kwargs)
    wrapper.__name__ = func.__name__
    return wrapper

def git_auto_push(file_path=None):
    """自动将新增图片提交并推送到 GitHub（触发前端部署）"""
    try:
        project_root = os.path.join(os.path.dirname(__file__), '..')
        subprocess.run(['git', 'add', '.'], cwd=project_root, check=True)
        commit_msg = 'auto: upload image' if file_path else 'auto: backend update'
        subprocess.run(['git', 'commit', '-m', commit_msg], cwd=project_root, check=True)
        subprocess.run(['git', 'push'], cwd=project_root, check=True)
        return True
    except Exception as e:
        print(f"Git push 失败: {e}")  # 日志中查看
        return False

# ------------------- 初始化数据库 -------------------
with app.app_context():
    init_db()

# ------------------- 静态文件（仅开发时使用，生产由 CloudBase 提供）-------------------
@app.route('/images/<path:filename>')
def uploaded_image(filename):
    return send_from_directory(Config.IMAGE_UPLOAD_FOLDER, filename)

# ------------------- 认证 API -------------------
@app.route('/api/login', methods=['POST'])
def login():
    data = request.get_json()
    if not data or data.get('password') != Config.ADMIN_PASSWORD:
        return jsonify({'error': '密码错误'}), 403
    payload = {
        'role': 'admin',
        'exp': datetime.datetime.utcnow() + datetime.timedelta(days=30)
    }
    token = jwt.encode(payload, Config.JWT_SECRET, algorithm='HS256')
    return jsonify({'token': token})

# ------------------- 文章 API -------------------
@app.route('/api/posts', methods=['GET'])
def get_posts():
    """获取文章列表，支持分页、搜索、标签、星标"""
    page = request.args.get('page', 1, type=int)
    per_page = request.args.get('per_page', 10, type=int)
    search = request.args.get('search', '')
    tag = request.args.get('tag', '')
    starred = request.args.get('starred', 0, type=int)

    offset = (page - 1) * per_page
    query = "SELECT * FROM posts WHERE 1=1"
    params = []

    if search:
        query += " AND (title LIKE ? OR content LIKE ?)"
        params.extend([f'%{search}%', f'%{search}%'])
    if tag:
        query += " AND tags LIKE ?"
        params.append(f'%{tag}%')
    if starred:
        query += " AND is_starred = 1"

    query += " ORDER BY is_starred DESC, created_at DESC LIMIT ? OFFSET ?"
    params.extend([per_page, offset])

    db = get_db()
    posts = db.execute(query, params).fetchall()
    total = db.execute("SELECT COUNT(*) FROM posts WHERE 1=1" +
                       (" AND (title LIKE ? OR content LIKE ?)" if search else "") +
                       (" AND tags LIKE ?" if tag else "") +
                       (" AND is_starred = 1" if starred else ""),
                       [f'%{search}%', f'%{search}%'] if search else ([] + ([f'%{tag}%'] if tag else []) + ([1] if starred else []))).fetchone()[0]
    db.close()

    return jsonify({
        'posts': [dict(row) for row in posts],
        'total': total,
        'page': page,
        'per_page': per_page
    })

@app.route('/api/posts/<slug>', methods=['GET'])
def get_post(slug):
    db = get_db()
    post = db.execute("SELECT * FROM posts WHERE slug = ?", (slug,)).fetchone()
    db.close()
    if not post:
        abort(404)
    return jsonify(dict(post))

@app.route('/api/posts', methods=['POST'])
@jwt_required
def create_post():
    data = request.get_json()
    title = data.get('title')
    content = data.get('content', '')
    tags = data.get('tags', '')
    mood = data.get('mood', 'neutral')
    slug = generate_slug(title)
    # 保证 slug 唯一
    db = get_db()
    existing = db.execute("SELECT id FROM posts WHERE slug = ?", (slug,)).fetchone()
    if existing:
        slug = f"{slug}-{uuid.uuid4().hex[:6]}"
    db.execute(
        "INSERT INTO posts (title, slug, content, tags, mood) VALUES (?, ?, ?, ?, ?)",
        (title, slug, content, tags, mood)
    )
    db.commit()
    db.close()
    return jsonify({'slug': slug}), 201

@app.route('/api/posts/<slug>', methods=['PUT'])
@jwt_required
def update_post(slug):
    data = request.get_json()
    db = get_db()
    post = db.execute("SELECT * FROM posts WHERE slug = ?", (slug,)).fetchone()
    if not post:
        abort(404)
    db.execute(
        "UPDATE posts SET title=?, content=?, tags=?, mood=?, is_starred=?, updated_at=CURRENT_TIMESTAMP WHERE slug=?",
        (data.get('title', post['title']),
         data.get('content', post['content']),
         data.get('tags', post['tags']),
         data.get('mood', post['mood']),
         data.get('is_starred', post['is_starred']),
         slug)
    )
    db.commit()
    db.close()
    return jsonify({'message': '更新成功'})

@app.route('/api/posts/<slug>', methods=['DELETE'])
@jwt_required
def delete_post(slug):
    db = get_db()
    db.execute("DELETE FROM posts WHERE slug = ?", (slug,))
    db.commit()
    db.close()
    return jsonify({'message': '已删除'})

# ------------------- 图片上传 API -------------------
@app.route('/api/upload', methods=['POST'])
@jwt_required
def upload_image():
    if 'image' not in request.files:
        return jsonify({'error': '未选择文件'}), 400
    file = request.files['image']
    if file.filename == '' or not allowed_file(file.filename):
        return jsonify({'error': '不允许的文件类型'}), 400

    # 生成唯一文件名
    ext = file.filename.rsplit('.', 1)[1].lower()
    filename = f"{uuid.uuid4().hex}.{ext}"
    save_path = os.path.join(Config.IMAGE_UPLOAD_FOLDER, filename)

    # 确保目录存在
    os.makedirs(Config.IMAGE_UPLOAD_FOLDER, exist_ok=True)
    file.save(save_path)

    # 尝试自动 git push，让图片上线到 CloudBase
    git_auto_push(file_path=save_path)

    # 返回可访问 URL（开发时指向后端，部署后域名按 Config 配置）
    image_url = f"{Config.FRONTEND_BASE_URL}/images/{filename}"
    return jsonify({'url': image_url}), 201

# ------------------- 打卡任务 API -------------------
@app.route('/api/tasks', methods=['GET'])
def get_active_task():
    db = get_db()
    task = db.execute("SELECT * FROM daily_tasks WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1").fetchone()
    db.close()
    return jsonify(dict(task) if task else {})

@app.route('/api/tasks', methods=['POST'])
@jwt_required
def create_task():
    data = request.get_json()
    task_text = data.get('task_text')
    if not task_text:
        return jsonify({'error': '任务内容不能为空'}), 400
    db = get_db()
    # 先停用旧任务
    db.execute("UPDATE daily_tasks SET is_active = 0")
    db.execute("INSERT INTO daily_tasks (task_text) VALUES (?)", (task_text,))
    db.commit()
    db.close()
    return jsonify({'message': '打卡任务已更新'}), 201

# 访客打卡记录在客户端 localStorage 中，不需要 API（只需获取任务文本）

# ------------------- 评论 API -------------------
@app.route('/api/comments/<slug>', methods=['GET'])
def get_comments(slug):
    db = get_db()
    post = db.execute("SELECT id FROM posts WHERE slug = ?", (slug,)).fetchone()
    if not post:
        abort(404)
    comments = db.execute("SELECT * FROM comments WHERE post_id = ? ORDER BY created_at ASC", (post['id'],)).fetchall()
    db.close()
    return jsonify([dict(c) for c in comments])

@app.route('/api/comments/<slug>', methods=['POST'])
def add_comment(slug):
    db = get_db()
    post = db.execute("SELECT id FROM posts WHERE slug = ?", (slug,)).fetchone()
    if not post:
        abort(404)
    data = request.get_json()
    author_name = data.get('author_name', '匿名')
    author_email = data.get('author_email', '')
    content = data.get('content', '')
    if not content.strip():
        return jsonify({'error': '评论不能为空'}), 400
    # 简易防垃圾：蜜罐字段（前端隐藏，机器人会填）
    if data.get('website'):  # 隐藏字段，正常用户看不到
        return jsonify({'error': '垃圾评论被拦截'}), 400

    db.execute(
        "INSERT INTO comments (post_id, author_name, author_email, content) VALUES (?, ?, ?, ?)",
        (post['id'], author_name, author_email, content)
    )
    db.commit()
    db.close()
    return jsonify({'message': '评论成功'}), 201

@app.route('/api/comments/<int:comment_id>', methods=['DELETE'])
@jwt_required
def delete_comment(comment_id):
    db = get_db()
    db.execute("DELETE FROM comments WHERE id = ?", (comment_id,))
    db.commit()
    db.close()
    return jsonify({'message': '评论已删除'})

# ------------------- 标签/归档 API -------------------
@app.route('/api/tags', methods=['GET'])
def get_tags():
    db = get_db()
    rows = db.execute("SELECT tags FROM posts").fetchall()
    tag_set = set()
    for row in rows:
        if row['tags']:
            for t in row['tags'].split(','):
                t = t.strip()
                if t:
                    tag_set.add(t)
    db.close()
    return jsonify(sorted(list(tag_set)))

@app.route('/api/archives', methods=['GET'])
def get_archives():
    db = get_db()
    rows = db.execute("SELECT strftime('%Y-%m', created_at) as month, COUNT(*) as count FROM posts GROUP BY month ORDER BY month DESC").fetchall()
    db.close()
    return jsonify([dict(r) for r in rows])

# ------------------- 启动 -------------------
if __name__ == '__main__':
    app.run(debug=True, port=5000)