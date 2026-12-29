(function () {
  'use strict';

  var app = document.getElementById('app');
  var toggle = document.getElementById('menuToggle');
  if (toggle) {
    toggle.addEventListener('click', function () {
      app.classList.toggle('collapsed');
      var collapsed = app.classList.contains('collapsed');
      toggle.setAttribute('aria-label', collapsed ? '展开侧边栏' : '收起侧边栏');
      toggle.setAttribute('title', collapsed ? '展开侧边栏' : '收起侧边栏');
    });
  }

  document.querySelectorAll('.tab-close').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var tab = btn.closest('.tab');
      if (!tab) return;
      if (tab.classList.contains('active')) {
        var other = document.querySelector('.tab:not(.active)');
        var link = other && (other.querySelector('.tab-main[href]') || other);
        var href = link && link.getAttribute('href');
        if (href) location.href = href;
      } else {
        tab.remove();
      }
    });
  });

  window.App = {
    toast: function (msg) {
      var wrap = document.getElementById('toastWrap');
      if (!wrap) return;
      var el = document.createElement('div');
      el.className = 'toast';
      el.textContent = msg;
      wrap.appendChild(el);
      setTimeout(function () {
        el.classList.add('out');
        setTimeout(function () { el.remove(); }, 220);
      }, 2200);
    }
  };
})();
