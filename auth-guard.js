/**
 * Google 登入守門員
 * - 每個頁面在 <head> 載入：firebase-app、firebase-auth、firebase-firestore，再載入本檔
 * - 沒登入 → 蓋住整個頁面，顯示「使用 Google 登入」
 * - 登入後用 Firestore 試讀一次；被安全規則拒絕（不是你的帳號）→ 自動登出並提示
 * - 真正擋資料的是 Firestore 安全規則（firestore.rules），這裡只負責畫面
 */
(function () {
  const firebaseConfig = {
    apiKey: "AIzaSyBPqxlLb0HZrgUxGUVzDgwJkVZyEl4huWg",
    authDomain: "student-lottery-system.firebaseapp.com",
    projectId: "student-lottery-system",
    storageBucket: "student-lottery-system.firebasestorage.app",
    messagingSenderId: "983071986359",
    appId: "1:983071986359:web:a1a5d82bbe058180d6b332"
  };
  if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);

  const auth = firebase.auth();
  const db = firebase.firestore();

  // 先把頁面藏起來，驗證通過才顯示
  const style = document.createElement('style');
  style.textContent = `
    html.auth-pending body > *:not(#auth-gate) { visibility: hidden !important; }
    #auth-gate {
      position: fixed; inset: 0; z-index: 2147483647;
      display: flex; align-items: center; justify-content: center;
      background: linear-gradient(135deg,#eef2ff 0%,#f8fafc 45%,#fce7f3 100%);
      font-family: Huninn,'Microsoft JhengHei','PingFang TC',sans-serif; color: #111827;
    }
    #auth-gate .box {
      background: #fff; border-radius: 20px; padding: 36px 32px; width: min(360px, 90vw);
      box-shadow: 0 20px 50px rgba(15,23,42,.12); text-align: center;
    }
    #auth-gate h2 { margin: 0 0 8px; font-size: 22px; }
    #auth-gate p { margin: 0 0 22px; color: #475569; font-size: 15px; line-height: 1.6; }
    #auth-gate button {
      display: inline-flex; align-items: center; gap: 10px; cursor: pointer;
      border: 1px solid #dadce0; background: #fff; border-radius: 999px;
      padding: 10px 22px; font-size: 15px; font-family: inherit; color: #1f2937;
    }
    #auth-gate button:hover { background: #f8fafc; }
    #auth-gate button[disabled] { opacity: .6; cursor: wait; }
    #auth-gate .msg { margin-top: 16px; min-height: 1.4em; font-size: 14px; color: #dc2626; }
    #auth-signout {
      position: fixed; left: 10px; bottom: 10px; z-index: 2147483646;
      border: none; background: rgba(15,23,42,.55); color: #fff; cursor: pointer;
      border-radius: 999px; padding: 5px 12px; font-size: 12px; opacity: .5;
    }
    #auth-signout:hover { opacity: 1; }
  `;
  document.head.appendChild(style);
  document.documentElement.classList.add('auth-pending');

  const GOOGLE_ICON = '<svg width="18" height="18" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>';

  let gate, btn, msg;

  function whenBody(fn) {
    if (document.body) fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  function showGate(message) {
    whenBody(() => {
      if (!gate) {
        gate = document.createElement('div');
        gate.id = 'auth-gate';
        gate.innerHTML = `
          <div class="box">
            <h2>🔒 請先登入</h2>
            <p>此系統僅限管理者使用，<br>請使用 Google 帳號登入。</p>
            <button type="button">${GOOGLE_ICON}<span>使用 Google 登入</span></button>
            <div class="msg"></div>
          </div>`;
        btn = gate.querySelector('button');
        msg = gate.querySelector('.msg');
        btn.addEventListener('click', signIn);
        document.body.appendChild(gate);
      }
      gate.style.display = 'flex';
      btn.disabled = false;
      msg.textContent = message || '';
    });
  }

  function unlock() {
    whenBody(() => {
      if (gate) gate.remove();
      gate = null;
      document.documentElement.classList.remove('auth-pending');
      if (!document.getElementById('auth-signout')) {
        const out = document.createElement('button');
        out.id = 'auth-signout';
        out.type = 'button';
        out.textContent = '登出';
        out.title = auth.currentUser ? auth.currentUser.email : '';
        out.addEventListener('click', () => auth.signOut().then(() => location.reload()));
        document.body.appendChild(out);
      }
    });
  }

  async function signIn() {
    if (location.protocol === 'file:') {
      msg.textContent = '直接開啟檔案（file://）無法使用 Google 登入，請改用 http://localhost 或上傳後的網址開啟';
      return;
    }
    btn.disabled = true;
    msg.textContent = '';
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await auth.signInWithPopup(provider);
      // 重新載入，讓頁面程式在已登入狀態下開始讀取資料
      location.reload();
    } catch (err) {
      if (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment') {
        auth.signInWithRedirect(provider);
        return;
      }
      btn.disabled = false;
      if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') return;
      if (err.code === 'auth/unauthorized-domain') {
        msg.textContent = '此網域尚未加入 Firebase 授權網域';
      } else {
        msg.textContent = '登入失敗：' + (err.message || err.code);
      }
    }
  }

  let checked = false;
  auth.onAuthStateChanged(async (user) => {
    if (!user) {
      showGate();
      return;
    }
    if (checked) return;
    checked = true;
    try {
      // 試讀一次：Firestore 規則只放行你的帳號，其他帳號會被拒絕
      await db.collection('_access').doc('check').get();
      unlock();
    } catch (err) {
      checked = false;
      if (err.code === 'permission-denied') {
        await auth.signOut();
        showGate('帳號 ' + user.email + ' 沒有使用權限');
      } else {
        showGate('無法連線驗證權限，請重新整理再試一次');
      }
    }
  });
})();
