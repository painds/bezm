'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const loginView = document.getElementById('loginView');
  const dashboardView = document.getElementById('dashboardView');
  const loginForm = document.getElementById('loginForm');
  const loginAlert = document.getElementById('loginAlert');
  const logoutBtn = document.getElementById('logoutBtn');

  let csrfToken = '';

  const fetchCsrf = async () => {
    const res = await fetch('/api/csrf-token', { credentials: 'same-origin' });
    const data = await res.json();
    if (data.ok) csrfToken = data.csrfToken;
  };

  const tdText = (val) => {
    const td = document.createElement('td');
    td.textContent = String(val ?? '');
    return td;
  };

  const loadDashboard = async () => {
    const [appsRes, msgsRes, logsRes] = await Promise.all([
      fetch('/api/admin/applications', { credentials: 'same-origin' }),
      fetch('/api/admin/messages', { credentials: 'same-origin' }),
      fetch('/api/admin/audit-logs', { credentials: 'same-origin' })
    ]);

    if (!appsRes.ok) return;
    const appsData = await appsRes.json();
    const msgsData = await msgsRes.json();
    const logsData = await logsRes.json();

    document.getElementById('stTotal').textContent = String(appsData.stats.total);
    document.getElementById('stAsil').textContent = String(appsData.stats.asil);
    document.getElementById('stYedek').textContent = String(appsData.stats.yedek);
    document.getElementById('stMsgs').textContent = String((msgsData.messages || []).length);

    const appsBody = document.getElementById('appsTableBody');
    appsBody.innerHTML = '';
    for (const app of appsData.applications || []) {
      const tr = document.createElement('tr');
      tr.append(
        tdText(app.reference_code),
        tdText(app.full_name),
        tdText(app.university),
        tdText(app.semester + '. Dönem'),
        tdText(Number(app.gano).toFixed(2)),
        tdText(app.tubitak_2209 ? 'Evet' : 'Hayır'),
        tdText(`${app.email} / ${app.phone}`)
      );

      const tdStatus = document.createElement('td');
      const sel = document.createElement('select');
      sel.className = 'status-select';
      for (const optVal of ['beklemede', 'asil', 'yedek', 'reddedildi']) {
        const opt = document.createElement('option');
        opt.value = optVal;
        opt.textContent = optVal;
        if (app.status === optVal) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', async () => {
        if (!csrfToken) await fetchCsrf();
        const r = await fetch(`/api/admin/applications/${app.id}`, {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken
          },
          body: JSON.stringify({ status: sel.value })
        });
        if (r.ok) {
          loadDashboard();
        }
      });
      tdStatus.appendChild(sel);
      tr.appendChild(tdStatus);
      appsBody.appendChild(tr);
    }

    const msgsBody = document.getElementById('msgsTableBody');
    msgsBody.innerHTML = '';
    for (const m of msgsData.messages || []) {
      const tr = document.createElement('tr');
      tr.append(
        tdText(m.created_at),
        tdText(m.full_name),
        tdText(m.email),
        tdText(m.subject),
        tdText(m.message)
      );
      msgsBody.appendChild(tr);
    }

    const auditBody = document.getElementById('auditTableBody');
    auditBody.innerHTML = '';
    for (const l of logsData.logs || []) {
      const tr = document.createElement('tr');
      tr.append(
        tdText(l.created_at),
        tdText(l.event_type),
        tdText(l.actor),
        tdText(l.ip_address),
        tdText(l.details)
      );
      auditBody.appendChild(tr);
    }
  };

  const checkSession = async () => {
    await fetchCsrf();
    const res = await fetch('/api/admin/me', { credentials: 'same-origin' });
    if (res.ok) {
      const data = await res.json();
      loginView.classList.add('is-hidden');
      dashboardView.classList.remove('is-hidden');
      document.getElementById('adminUserLabel').textContent = `Oturum: ${data.username}`;
      loadDashboard();
    }
  };

  checkSession();

  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!csrfToken) await fetchCsrf();
      const fd = new FormData(loginForm);
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          username: fd.get('username'),
          password: fd.get('password')
        })
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        loginAlert.className = 'form-alert';
        await checkSession();
      } else {
        loginAlert.textContent = data.error || 'Giriş başarısız.';
        loginAlert.className = 'form-alert is-visible is-error';
      }
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      if (!csrfToken) await fetchCsrf();
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': csrfToken }
      });
      dashboardView.classList.add('is-hidden');
      loginView.classList.remove('is-hidden');
    });
  }

  document.querySelectorAll('.admin-tabs .day-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-panel');
      document.querySelectorAll('.admin-tabs .day-tab').forEach((b) => {
        b.classList.toggle('is-active', b === btn);
      });
      ['appsPanel', 'msgsPanel', 'auditPanel'].forEach((id) => {
        document.getElementById(id).classList.toggle('is-hidden', id !== target);
      });
    });
  });
});
