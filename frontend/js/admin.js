const API_BASE = window.location.origin;
let editor, preview, uploadArea, taskInput, loginSection, adminSection;
let token = localStorage.getItem('admin_token');

document.addEventListener('DOMContentLoaded', () => {
    loginSection = document.getElementById('login-section');
    adminSection = document.getElementById('admin-section');
    editor = document.getElementById('editor');
    preview = document.getElementById('preview');
    uploadArea = document.getElementById('upload-area');
    taskInput = document.getElementById('task-input');

    if (token) {
        checkAuth();
    } else {
        showLogin();
    }

    // 登录表单
    document.getElementById('login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const password = document.getElementById('password').value;
        const res = await fetch(`${API_BASE}/api/login`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({password})
        });
        if (res.ok) {
            const data = await res.json();
            token = data.token;
            localStorage.setItem('admin_token', token);
            showAdmin();
        } else {
            alert('密码错误');
        }
    });

    // 写作与预览
    editor.addEventListener('input', renderPreview);
    document.getElementById('publish-btn').addEventListener('click', publishPost);

    // 图片上传（拖拽、粘贴、点击）
    setupImageUpload();

    // 任务发布
    document.getElementById('task-publish-btn').addEventListener('click', publishTask);

    // 加载当前任务
    loadCurrentTask();
});

function showLogin() {
    loginSection.style.display = 'block';
    adminSection.style.display = 'none';
}

function showAdmin() {
    loginSection.style.display = 'none';
    adminSection.style.display = 'block';
}

async function checkAuth() {
    const testRes = await fetch(`${API_BASE}/api/posts?per_page=1`, {
        headers: {'Authorization': `Bearer ${token}`}
    });
    if (testRes.ok) {
        showAdmin();
    } else {
        localStorage.removeItem('admin_token');
        token = null;
        showLogin();
    }
}

function renderPreview() {
    // 使用 marked 渲染（需已加载 CDN）
    if (typeof marked !== 'undefined') {
        preview.innerHTML = marked.parse(editor.value);
        document.querySelectorAll('pre code').forEach(block => hljs.highlightElement(block));
    }
}

async function publishPost() {
    const title = document.getElementById('title').value;
    const content = editor.value;
    const tags = document.getElementById('tags').value;
    const mood = document.getElementById('mood-select').value;

    if (!title || !content) {
        alert('标题和内容不能为空');
        return;
    }

    const postData = { title, content, tags, mood };
    const slug = new URLSearchParams(window.location.search).get('edit');
    let res;
    if (slug) {
        res = await fetch(`${API_BASE}/api/posts/${slug}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(postData)
        });
    } else {
        res = await fetch(`${API_BASE}/api/posts`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(postData)
        });
    }

    if (res.ok) {
        alert('发布成功！文章已上线');
        // 清空表单
        document.getElementById('title').value = '';
        editor.value = '';
        preview.innerHTML = '';
        // 自动推送到 GitHub（后端已处理）
    } else {
        alert('发布失败');
    }
}

function setupImageUpload() {
    // 点击上传
    document.getElementById('file-input').addEventListener('change', uploadFile);
    // 拖拽上传
    uploadArea.addEventListener('dragover', e => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });
    uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('dragover'));
    uploadArea.addEventListener('drop', e => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        const files = e.dataTransfer.files;
        if (files.length) uploadFile({ target: { files } });
    });
    // 剪贴板粘贴
    document.addEventListener('paste', e => {
        const items = e.clipboardData.items;
        for (let item of items) {
            if (item.type.startsWith('image/')) {
                const file = item.getAsFile();
                uploadFile({ target: { files: [file] } });
                break;
            }
        }
    });
}

async function uploadFile(event) {
    const file = event.target.files[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('image', file);

    const res = await fetch(`${API_BASE}/api/upload`, {
        method: 'POST',
        headers: {'Authorization': `Bearer ${token}`},
        body: formData
    });

    if (res.ok) {
        const data = await res.json();
        // 插入 Markdown 图片语法到编辑器
        const imageMd = `![](${data.url})`;
        const cursorPos = editor.selectionStart;
        editor.value = editor.value.substring(0, cursorPos) + imageMd + editor.value.substring(cursorPos);
        renderPreview();
    } else {
        alert('上传失败，检查文件类型或登录状态');
    }
}

async function publishTask() {
    const text = taskInput.value.trim();
    if (!text) return alert('任务内容不能为空');
    await fetch(`${API_BASE}/api/tasks`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ task_text: text })
    });
    alert('打卡任务已更新');
    taskInput.value = '';
}

async function loadCurrentTask() {
    const res = await fetch(`${API_BASE}/api/tasks`);
    const task = await res.json();
    if (task.task_text) {
        document.getElementById('current-task').textContent = `当前任务：${task.task_text}`;
    }
}