(function () {
  const mode = document.documentElement.dataset.fx || 'full';
  const osCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const calm = mode === 'off' || osCalm; // walang animation
  const light = mode === 'reduced'; // bawas

  const COLORS = ['#ff6b6b', '#ffd23f', '#6bcf7f', '#5bc0f8', '#9b7ede', '#ff9f43'];
  const EMOJI = ['🎉', '⭐', '🍎', '🎈', '✨', '🍌'];
  const FLOAT = ['⭐', '🎈', '🦋', '🍎', '🌈', '🐝', '🍌', '🥕'];

  // ---------- Confetti ----------
  function confetti(x, y, n) {
    if (calm) return;
    n = n || 46;
    if (light) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const el = document.createElement('i');
      el.className = 'confetti';
      if (Math.random() < 0.25) {
        el.textContent = EMOJI[Math.floor(Math.random() * EMOJI.length)];
        el.classList.add('c-emoji');
      } else {
        el.style.background = COLORS[i % COLORS.length];
      }
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.style.setProperty('--dx', (Math.random() * 2 - 1) * 340 + 'px');
      el.style.setProperty('--dy', -(80 + Math.random() * 260) + 'px');
      el.style.setProperty('--rot', Math.random() * 900 - 450 + 'deg');
      el.style.animationDuration = 1.3 + Math.random() * 0.9 + 's';
      document.body.appendChild(el);
      el.addEventListener('animationend', () => el.remove());
    }
  }
  window.confetti = confetti;

  // ---------- Success alert: confetti at kusang pagkawala ----------
  const ok = document.querySelector('.alert-success');
  if (ok) {
    if (!/nabura|burahin|binura|deleted|removed|cleared/i.test(ok.textContent)) {
      confetti(window.innerWidth / 2, 160, 50);
    }
    setTimeout(() => {
      ok.classList.add('fade-out');
      setTimeout(() => ok.remove(), 600);
    }, 6000);
  }

  // Attendance: confetti pagkatapos mag-save
  const attForm = document.getElementById('attForm');
  if (attForm && attForm.dataset.justSaved === '1') {
    setTimeout(() => confetti(window.innerWidth / 2, 200, 60), 350);
  }

  // ---------- Count-up ng mga numero ----------
  if (!calm) {
    document
      .querySelectorAll('.mini-stat h4:not([id]), .prog-tile h4, .stat-card h2:not([data-count])')
      .forEach((el) => {
        const text = el.textContent.trim();
        if (!/^\d+$/.test(text)) return;
        const target = parseInt(text, 10);
        if (target === 0) return;
        const start = performance.now();
        const dur = 900;
        (function tick(now) {
          const p = Math.min((now - start) / dur, 1);
          el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
          if (p < 1) requestAnimationFrame(tick);
        })(start);
      });
  }

  // ---------- Scroll reveal ng mga panel (Buo lang) ----------
  if (!calm && !light && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        let i = 0;
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          en.target.style.transitionDelay = i++ * 90 + 'ms';
          en.target.classList.add('in');
          io.unobserve(en.target);
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -40px 0px' }
    );
    document.querySelectorAll('.panel').forEach((p) => {
      p.classList.add('reveal');
      io.observe(p);
    });
  }

  // ---------- Ripple sa dilaw na buttons ----------
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.btn-kid');
    if (!b || calm) return;
    const r = b.getBoundingClientRect();
    const s = Math.max(r.width, r.height);
    const sp = document.createElement('span');
    sp.className = 'ripple';
    sp.style.width = sp.style.height = s + 'px';
    sp.style.left = e.clientX - r.left - s / 2 + 'px';
    sp.style.top = e.clientY - r.top - s / 2 + 'px';
    b.appendChild(sp);
    sp.addEventListener('animationend', () => sp.remove());
  });

  // ---------- Mascot ----------
  const MSGS = window.FX_MSGS && window.FX_MSGS.length ? window.FX_MSGS : ['🍎'];
  const mascot = document.querySelector('.mascot');
  if (mascot) {
    let idx = Math.floor(Math.random() * MSGS.length);
    let timer;
    mascot.addEventListener('click', () => {
      mascot.classList.remove('jump');
      void mascot.offsetWidth;
      if (!calm) mascot.classList.add('jump');

      let bubble = document.querySelector('.mascot-bubble');
      if (!bubble) {
        bubble = document.createElement('div');
        bubble.className = 'mascot-bubble';
        mascot.closest('.brand').appendChild(bubble);
      }
      bubble.textContent = MSGS[idx++ % MSGS.length];
      bubble.classList.add('show');
      clearTimeout(timer);
      timer = setTimeout(() => bubble.classList.remove('show'), 3600);

      const r = mascot.getBoundingClientRect();
      confetti(r.left + r.width / 2, r.top + r.height / 2, 16);
    });
  }

  // ---------- Lumulutang na emoji (Buo lang) ----------
  if (!calm && !light) {
    for (let i = 0; i < 9; i++) {
      const s = document.createElement('span');
      s.className = 'floater';
      s.textContent = FLOAT[i % FLOAT.length];
      s.style.left = Math.random() * 96 + 'vw';
      s.style.fontSize = 18 + Math.random() * 18 + 'px';
      s.style.animationDuration = 22 + Math.random() * 22 + 's';
      s.style.animationDelay = -Math.random() * 30 + 's';
      s.style.setProperty('--sway', Math.random() * 120 - 60 + 'px');
      document.body.appendChild(s);
    }
  }

  // ---------- Loading bus kapag lumilipat ng page (Buo lang) ----------
  if (!calm && !light) {
    const loader = document.createElement('div');
    loader.className = 'page-loader';
    loader.innerHTML = '<span>🚌</span>';
    document.body.appendChild(loader);

    let hideTimer;
    function showLoader() {
      loader.classList.add('on');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => loader.classList.remove('on'), 5000);
    }

    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href]');
      if (a) {
        const href = a.getAttribute('href') || '';
        const samePageAnchor =
          href.startsWith('#') || (a.pathname === location.pathname && a.search === location.search && a.hash);
        if (
          a.origin === location.origin &&
          !a.target &&
          !a.hasAttribute('download') &&
          !samePageAnchor &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.shiftKey
        ) {
          showLoader();
        }
      } else if (e.target.closest('tr.clickable') && !e.target.closest('button, form')) {
        showLoader();
      }
    });

    // Hindi ipapakita kung nakansela ang confirm("Burahin?")
    document.addEventListener('submit', (e) => {
      if (!e.defaultPrevented) showLoader();
    });

    window.addEventListener('pageshow', () => loader.classList.remove('on'));
  }
})();