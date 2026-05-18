const API_BASE = window.location.origin;
let slug;

document.addEventListener('DOMContentLoaded', async () => {
    slug = new URLSearchParams(window.location.search).get('slug');
    if (!slug) {
        document.body.innerHTML = '文章不存在';
        return;
    }
    await loadPost();
    await loadComments();
    setupCommentForm();
    // 代码高亮
    document.querySelectorAll('pre code').forEach(block => hljs.highlightElement(block));
});

async function loadPost() {
    const res = await fetch(`${API_BASE}/api/posts/${slug}`);
    if (!res.ok) {
        document.getElementById('post-content').innerHTML = '文章加载失败';
        return;
    }
    const post = await res.json();
    document.title = post.title + ' - 成长笔记';
    document.getElementById('post-title').textContent = post.title;
    document.getElementById('post-date').textContent = formatDate(post.created_at);
    const moodEmoji = getMoodEmoji(post.mood);
    document.getElementById('mood-display').textContent = moodEmoji;
    // 渲染 Markdown
    if (typeof marked !== 'undefined') {
        document.getElementById('post-content').innerHTML = marked.parse(post.content);
    }
}

async function loadComments() {
    const res = await fetch(`${API_BASE}/api/comments/${slug}`);
    const comments = await res.json();
    const container = document.getElementById('comments-list');
    container.innerHTML = comments.map(c => `
    <div class="comment">
      <div class="comment-avatar"><i class="fas fa-feather-alt"></i></div>
      <div class="comment-body">
        <div class="comment-author">${escapeHtml(c.author_name)} · ${formatDate(c.created_at)}</div>
        <div class="comment-content">${marked ? marked.parse(c.content) : escapeHtml(c.content)}</div>
      </div>
    </div>
  `).join('');
}

function setupCommentForm() {
    document.getElementById('comment-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('comment-name').value || '匿名';
        const email = document.getElementById('comment-email').value;
        const content = document.getElementById('comment-content').value;
        // 蜜罐字段（隐藏）
        const website = document.getElementById('website').value;
        if (website) return; // 机器人

        const res = await fetch(`${API_BASE}/api/comments/${slug}`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ author_name: name, author_email: email, content, website })
        });
        if (res.ok) {
            document.getElementById('comment-content').value = '';
            loadComments();
        } else {
            alert('评论失败');
        }
    });
}