// API 基础地址（自动适配当前域名）
const API_BASE = window.location.origin;

// DOM 元素
let postsContainer, searchInput, tagFilter, archivesList, checkinBtn, installPrompt;

document.addEventListener('DOMContentLoaded', () => {
    postsContainer = document.getElementById('posts-container');
    searchInput = document.getElementById('search-input');
    tagFilter = document.getElementById('tag-filter');
    archivesList = document.getElementById('archives-list');
    checkinBtn = document.getElementById('checkin-btn');
    installPrompt = document.getElementById('install-prompt');

    // 初始加载
    loadPosts();
    loadTags();
    loadArchives();
    initCheckin();
    initInstallPrompt();
    initOfflineDetection();
    registerSW();

    // 搜索事件
    searchInput.addEventListener('input', debounce(loadPosts, 300));
    tagFilter.addEventListener('change', loadPosts);
});

// 加载文章列表
async function loadPosts() {
    const search = searchInput.value;
    const tag = tagFilter.value;
    const url = new URL(`${API_BASE}/api/posts`);
    url.searchParams.set('search', search);
    if (tag) url.searchParams.set('tag', tag);

    try {
        const res = await fetch(url);
        const data = await res.json();
        renderPosts(data.posts);
    } catch (err) {
        console.error('加载文章失败', err);
        // 离线时尝试显示缓存数据（service worker 会返回缓存的 index.html，但文章列表仍需网络，可后续优化）
    }
}

function renderPosts(posts) {
    if (!posts.length) {
        postsContainer.innerHTML = '<p style="text-align:center; color:var(--text-secondary)">暂无笔记</p>';
        return;
    }
    postsContainer.innerHTML = posts.map(post => {
        const moodEmoji = getMoodEmoji(post.mood);
        const tags = post.tags ? post.tags.split(',').map(t => `<span class="tag">${t.trim()}</span>`).join('') : '';
        const starred = post.is_starred ? '<span class="star-badge"><i class="fas fa-star"></i></span>' : '';
        return `
      <article class="post-card">
        <div class="mood-icon">${moodEmoji}</div>
        ${starred}
        <h2><a href="post.html?slug=${post.slug}">${escapeHtml(post.title)}</a></h2>
        <div class="meta">${formatDate(post.created_at)}</div>
        <div class="excerpt">${stripMarkdown(post.content).substring(0, 150)}...</div>
        <div class="tag-list">${tags}</div>
      </article>
    `;
    }).join('');
}

function getMoodEmoji(mood) {
    const map = { happy: '😊', calm: '😌', tired: '😔', neutral: '📝' };
    return map[mood] || map.neutral;
}

// 标签、归档加载
async function loadTags() {
    const res = await fetch(`${API_BASE}/api/tags`);
    const tags = await res.json();
    tagFilter.innerHTML = '<option value="">全部标签</option>' + tags.map(t => `<option value="${t}">${t}</option>`).join('');
}

async function loadArchives() {
    const res = await fetch(`${API_BASE}/api/archives`);
    const archives = await res.json();
    archivesList.innerHTML = archives.map(a => `<li>${a.month} (${a.count}篇)</li>`).join('');
}

// 打卡功能（数据存 localStorage）
function initCheckin() {
    const today = new Date().toISOString().split('T')[0];
    const lastDate = localStorage.getItem('checkin_date');
    const streak = parseInt(localStorage.getItem('checkin_streak') || '0');

    if (lastDate === today) {
        checkinBtn.classList.add('checked');
        checkinBtn.innerHTML = '✓';
        checkinBtn.title = `已打卡，连续 ${streak} 天`;
    } else {
        checkinBtn.innerHTML = '<i class="far fa-check-circle"></i>';
    }

    checkinBtn.addEventListener('click', async () => {
        if (checkinBtn.classList.contains('checked')) return;
        // 获取任务文本（可忽略）
        const taskRes = await fetch(`${API_BASE}/api/tasks`).catch(() => {});
        let taskText = '今日任务';
        if (taskRes && taskRes.ok) {
            const task = await taskRes.json();
            taskText = task.task_text || taskText;
        }

        const now = new Date().toISOString().split('T')[0];
        const prevDate = localStorage.getItem('checkin_date');
        let streak = parseInt(localStorage.getItem('checkin_streak') || '0');

        if (prevDate === now) return; // 已打卡

        // 计算连续天数
        if (prevDate) {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            if (prevDate === yesterday.toISOString().split('T')[0]) {
                streak += 1;
            } else {
                streak = 1;
            }
        } else {
            streak = 1;
        }

        localStorage.setItem('checkin_date', now);
        localStorage.setItem('checkin_streak', streak);
        checkinBtn.classList.add('checked');
        checkinBtn.innerHTML = '✓';
        alert(`🎉 打卡成功！连续 ${streak} 天`);
    });
}

// PWA 安装引导
function initInstallPrompt() {
    let deferredPrompt;
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        installPrompt.classList.add('show');
    });

    document.getElementById('install-btn').addEventListener('click', async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
            installPrompt.classList.remove('show');
        }
        deferredPrompt = null;
    });

    document.getElementById('dismiss-install').addEventListener('click', () => {
        installPrompt.classList.remove('show');
    });
}

// 离线检测
function initOfflineDetection() {
    const banner = document.createElement('div');
    banner.className = 'offline-banner';
    banner.textContent = '当前为离线模式，部分图片可能无法加载';
    document.body.prepend(banner);

    window.addEventListener('online', () => document.body.classList.remove('offline'));
    window.addEventListener('offline', () => document.body.classList.add('offline'));
    if (!navigator.onLine) {
        document.body.classList.add('offline');
    }
}

// 注册 Service Worker
function registerSW() {
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/service-worker.js')
            .then(() => console.log('SW registered'))
            .catch(err => console.error('SW registration failed', err));
    }
}

// 工具函数
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function stripMarkdown(md) {
    return md.replace(/[#*`~>\[\]()!-]/g, '').substring(0, 200);
}

function formatDate(dateStr) {
    const d = new Date(dateStr);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function debounce(fn, delay) {
    let timer;
    return function(...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}