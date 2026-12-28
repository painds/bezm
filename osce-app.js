'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 1. Mobile Navigation Toggle
  const menuBtn = document.getElementById('menuTrigger');
  const unitNav = document.getElementById('unitNav');
  if (menuBtn && unitNav) {
    const closeMenu = () => {
      unitNav.classList.remove('is-open');
      menuBtn.setAttribute('aria-expanded', 'false');
    };

    menuBtn.addEventListener('click', () => {
      const open = unitNav.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });

    unitNav.querySelectorAll('a[href^="#"]').forEach((link) => {
      link.addEventListener('click', closeMenu);
    });

    document.addEventListener('click', (e) => {
      if (unitNav.classList.contains('is-open') && !unitNav.contains(e.target)) {
        closeMenu();
      }
    });
  }

  // 2. Subtle 3D Tilt Effect (Hero 3D Card + Feature Cards)
  if (!prefersReducedMotion) {
    const attachTilt = (el, maxDeg) => {
      el.addEventListener('mousemove', (e) => {
        const rect = el.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        const rotY = (x * maxDeg * 2).toFixed(2);
        const rotX = (-y * maxDeg * 2).toFixed(2);
        el.style.transform = `perspective(1000px) rotateX(${rotX}deg) rotateY(${rotY}deg) translateZ(4px)`;
      });
      el.addEventListener('mouseleave', () => {
        el.style.transform = '';
      });
    };

    const heroCard = document.getElementById('hero3dCard');
    if (heroCard) attachTilt(heroCard, 4.5);

    document.querySelectorAll('.tilt-card').forEach((card) => attachTilt(card, 2.2));
  }

  // 3. Subtle 3D Geometric Mesh Canvas in Hero
  const canvas = document.getElementById('hero3dCanvas');
  if (canvas && !prefersReducedMotion) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      let width = 0;
      let height = 0;
      const nodes = [];
      const NODE_COUNT = 26;

      const resize = () => {
        width = canvas.width = canvas.offsetWidth;
        height = canvas.height = canvas.offsetHeight;
      };
      resize();
      window.addEventListener('resize', resize);

      for (let i = 0; i < NODE_COUNT; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const r = 130 + Math.random() * 110;
        nodes.push({
          x: r * Math.sin(phi) * Math.cos(theta),
          y: r * Math.sin(phi) * Math.sin(theta),
          z: r * Math.cos(phi)
        });
      }

      let angle = 0;
      const render = () => {
        ctx.clearRect(0, 0, width, height);
        angle += 0.0022;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const cx = width * 0.72;
        const cy = height * 0.5;
        const fov = 420;

        const projected = nodes.map((n) => {
          const rx = n.x * cosA - n.z * sinA;
          const rz = n.x * sinA + n.z * cosA;
          const scale = fov / (fov + rz + 220);
          return {
            px: cx + rx * scale,
            py: cy + n.y * scale,
            scale
          };
        });

        ctx.lineWidth = 1;
        for (let i = 0; i < projected.length; i++) {
          for (let j = i + 1; j < projected.length; j++) {
            const dx = projected[i].px - projected[j].px;
            const dy = projected[i].py - projected[j].py;
            const dist = Math.hypot(dx, dy);
            if (dist < 135) {
              const alpha = (1 - dist / 135) * 0.28;
              ctx.strokeStyle = `rgba(255, 220, 230, ${alpha.toFixed(3)})`;
              ctx.beginPath();
              ctx.moveTo(projected[i].px, projected[i].py);
              ctx.lineTo(projected[j].px, projected[j].py);
              ctx.stroke();
            }
          }
        }

        for (const p of projected) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.beginPath();
          ctx.arc(p.px, p.py, Math.max(1.4, p.scale * 2.5), 0, Math.PI * 2);
          ctx.fill();
        }

        requestAnimationFrame(render);
      };
      requestAnimationFrame(render);
    }
  }

  // 4. Programme Day Tabs
  const dayTabs = document.querySelectorAll('.day-tab');
  const dayColumns = document.querySelectorAll('.day-column');
  const programGrid = document.getElementById('programGrid');

  dayTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const selected = tab.getAttribute('data-day');
      dayTabs.forEach((t) => {
        t.classList.toggle('is-active', t === tab);
        t.setAttribute('aria-selected', String(t === tab));
      });

      if (programGrid) {
        programGrid.classList.toggle('single-day', selected !== 'all');
      }

      dayColumns.forEach((col) => {
        const colDay = col.getAttribute('data-day');
        col.classList.toggle('is-hidden', selected !== 'all' && colDay !== selected);
      });
    });
  });

  // 5. Course Details Modal
  const courseDetails = {
    IlkTest: {
      title: 'İlk Test Detaylı İçerik',
      content: 'Bu derste, eğitim sürecine başlamadan önce öğrencilerin konuya ilişkin mevcut bilgi, anlayış ve klinik farkındalık düzeylerini ölçmek amacıyla yapılandırılmış bir ilk test uygulanacaktır. Kısa yanıtlar ve temel klinik senaryolar içerecek şekilde hazırlanmış olup, öğrencilerin güçlü ve gelişime açık yönlerini belirlemeye yönelik bir ön değerlendirme aracı olarak kullanılacaktır.'
    },
    PreoperatifAnamnez: {
      title: 'Preoperatif Anamnez Alma Detaylı İçerik',
      content: 'Bu derste, preoperatif dönemde hastadan anamnez almanın temel amacı, yaklaşımı ve sistematik adımları ele alınacaktır. Geçmiş hastalıklar, geçirilmiş ameliyatlar, kronik hastalıklar, kullanılan ilaçlar, alerjiler, ASA skoru gibi preoperatif değerlendirme araçları ve özel hasta grupları klinik örneklerle işlenecektir.'
    },
    HavayoluMuayenesi: {
      title: 'Havayolu Muayenesi Detaylı İçerik',
      content: 'Bu derste, cerrahi ve anestezi uygulamaları öncesinde havayolunun sistematik muayenesi ele alınacaktır. Mallampati sınıflaması, tiromental mesafe, ağız açıklığı, boyun hareket açıklığı ve zor havayolu öngörüsü yöntemleri klinik senaryolar eşliğinde tartışılacaktır.'
    },
    AnesteziCihazi: {
      title: 'Anestezi Cihazı Detaylı İçerik',
      content: 'Bu derste, modern anestezi cihazlarının yapısı, gaz kaynakları, akımmetreler, vaporizatörler, oksijen basınç alarm sistemleri, ventilatör modülleri, preoperatif kontroller ve sızıntı testi gibi güvenlik önlemleri detaylı biçimde anlatılacaktır.'
    },
    Istasyon1: {
      title: 'İstasyon 1 Detaylı İçerik',
      content: 'Simüle hasta kullanılarak öğrencilerin klinik iletişim kurma, yapılandırılmış anamnez alma ve temel fizik muayene becerilerini uygulamaları amaçlanmaktadır. Eğitmen gözlemiyle sözlü ve yazılı geri bildirim sağlanacaktır.'
    },
    Kapnografi: {
      title: 'Kapnografi Detaylı İçerik',
      content: 'End-tidal karbondioksit (EtCO₂) izlemenin fizyolojik temelleri, kapnogram eğrisinin yorumlanması, entübasyon doğrulaması, ventilasyon yeterliliği ve ani solunumsal komplikasyonların tanınması klinik örneklerle desteklenecektir.'
    },
    HavaEmbolisi: {
      title: 'Hava Embolisi Detaylı İçerik',
      content: 'Venöz ve arteriyel hava embolisinin oluşum mekanizmaları, risk faktörleri, "mill wheel" üfürümü, transözofageal eko ve kapnografi ile tanı yöntemleri ile Durant pozisyonu ve aspirasyon teknikleri vaka örnekleriyle tartışılacaktır.'
    },
    KardiyopulmonerResusitasyon: {
      title: 'Kardiyopulmoner Resüsitasyon Detaylı İçerik',
      content: 'AHA ve ERC güncel kılavuzlarına göre erişkin temel yaşam desteği (BLS) ve ileri yaşam desteği (ALS) uygulamaları, etkili göğüs kompresyonları, hava yolunun açılması ve AED kullanımı hem teorik hem pratik boyutlarıyla işlenecektir.'
    },
    YabanciCisim: {
      title: 'Yabancı Cisim Aspirasyonu ve Çıkartılması Detaylı İçerik',
      content: 'Pediatrik ve erişkin hastalarda solunum yoluna yabancı cisim kaçmasının patofizyolojisi, kısmi/tam obstrüksiyonda Heimlich manevrası, sırt ve göğüs basıları ile acil yaklaşım basamakları simülasyon uygulamalarıyla öğretilecektir.'
    },
    Istasyon2: {
      title: 'İstasyon 2 Detaylı İçerik',
      content: 'Simüle hasta ve maket kullanılarak temel yaşam desteği kapsamında kardiyopulmoner resüsitasyonun (CPR) uygulamalı eğitimi gerçekleştirilecektir. Hızlı karar verme, ekip içi iletişim ve AED kullanımı değerlendirilecektir.'
    },
    OksijenKarbondioksit: {
      title: 'Oksijen ve Karbondioksit Gazlarının Önemi Detaylı İçerik',
      content: 'Oksijen (O₂) ve karbondioksit (CO₂) gazlarının solunum fizyolojisindeki görevleri, hipoksi çeşitleri, asit-baz dengesi, FiO₂ ve EtCO₂ izlemi ile oksijen toksisitesi ve CO₂ retansiyonu yönetimi klinik örneklerle anlatılacaktır.'
    },
    OSCETanim: {
      title: 'Objektif Yapılandırılmış Klinik Sınavı (OSCE) Detaylı İçerik',
      content: 'OSCE sınav formatı, istasyon tasarımı, standardize hasta kullanımı ve objektif değerlendirme kriterleri (checklist ve global rating scale) örnekler üzerinden gösterilecektir.'
    },
    AkilciIlac: {
      title: 'Anestezide Akılcı İlaç Kullanımı Detaylı İçerik',
      content: 'Doğru ilacın, doğru dozda, doğru zamanda ve doğru hasta için uygulanması; polifarmasi, ilaç etkileşimleri, anestezik ajanlar, analjezikler, kas gevşeticiler ve farmakovijilans sistemlerinin önemi vaka örnekleriyle değerlendirilecektir.'
    },
    Istasyon3: {
      title: 'İstasyon 3 Detaylı İçerik',
      content: 'Simüle hasta kullanılarak hipoksemi ve hiperkarbinin klinik bulgularla tanınması, ayırıcı tanısı ve acil müdahale planı oluşturma becerileri uygulamalı olarak öğretilecektir.'
    },
    SonTest: {
      title: 'Son Test Detaylı İçerik',
      content: 'Eğitim süresi boyunca işlenen tüm konuların öğrenilme düzeyini ölçmek amacıyla kısa yanıtlar ve olgu temelli senaryolardan oluşan kapsamlı bir son test ve geri bildirim değerlendirmesi yapılacaktır.'
    },
    OSCESinav: {
      title: 'OSCE Sınavı ve Değerlendirilmesi Detaylı İçerik',
      content: 'Her istasyon için senaryolar, puanlama formları ve simülatörler hazırlanır. Öğrenciler 5-10 dakikalık rotasyonlarla istasyonlarda değerlendirilir ve kişisel performans karnesi sunulur.'
    },
    OSCESinav2: {
      title: 'OSCE Sınavı ve Değerlendirilmesi Detaylı İçerik',
      content: 'Gözlemciler adayların performansını checklist ve global rating scale ile puanlar; standart hastalar iletişim becerilerine dair yapılandırılmış geri bildirim verir.'
    }
  };

  const modalOverlay = document.getElementById('modalOverlay');
  const modalTitle = document.getElementById('modalTitle');
  const modalBody = document.getElementById('modalBody');
  const modalCloseBtn = document.getElementById('modalCloseBtn');

  const closeModal = () => {
    if (modalOverlay) {
      modalOverlay.classList.remove('is-open');
      modalOverlay.setAttribute('aria-hidden', 'true');
    }
  };

  document.querySelectorAll('.detail-btn[data-course]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-course');
      const info = courseDetails[key] || { title: key, content: 'Ders içeriği hazırlanıyor.' };
      if (modalTitle && modalBody && modalOverlay) {
        modalTitle.textContent = info.title;
        modalBody.textContent = info.content;
        modalOverlay.classList.add('is-open');
        modalOverlay.setAttribute('aria-hidden', 'false');
        if (modalCloseBtn) modalCloseBtn.focus();
      }
    });
  });

  if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeModal);
  if (modalOverlay) {
    modalOverlay.addEventListener('click', (e) => {
      if (e.target === modalOverlay) closeModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  // 6. Backend Integration (CSRF Token, Live Stats, Application & Contact Forms)
  let csrfToken = '';

  const fetchCsrf = async () => {
    try {
      const res = await fetch('/api/csrf-token', { credentials: 'same-origin' });
      const data = await res.json();
      if (data.ok && data.csrfToken) {
        csrfToken = data.csrfToken;
      }
    } catch {
      // Static preview mode fallback
    }
  };

  const loadStats = async () => {
    try {
      const res = await fetch('/api/stats', { credentials: 'same-origin' });
      const data = await res.json();
      if (data.ok && data.stats) {
        const el = document.getElementById('liveAppCount');
        if (el) el.textContent = String(data.stats.total);
      }
    } catch {
      // Ignore if backend is offline
    }
  };

  fetchCsrf();
  loadStats();

  const showAlert = (el, msg, isSuccess) => {
    if (!el) return;
    el.textContent = msg;
    el.className = 'form-alert is-visible ' + (isSuccess ? 'is-success' : 'is-error');
  };

  const appForm = document.getElementById('applicationForm');
  const appAlert = document.getElementById('applicationAlert');
  if (appForm) {
    appForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!csrfToken) await fetchCsrf();

      const submitBtn = appForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      const fd = new FormData(appForm);
      const payload = {
        full_name: fd.get('full_name'),
        email: fd.get('email'),
        phone: fd.get('phone'),
        university: fd.get('university'),
        semester: fd.get('semester'),
        gano: Number(fd.get('gano')),
        previous_2237a_count: Number(fd.get('previous_2237a_count') || 0),
        arbis_registered: fd.get('arbis_registered') === 'on',
        tubitak_2209: fd.get('tubitak_2209') === 'on',
        kvkk_accepted: fd.get('kvkk_accepted') === 'on',
        notes: fd.get('notes'),
        website: fd.get('website')
      };

      try {
        const res = await fetch('/api/applications', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken
          },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          showAlert(
            appAlert,
            `Başvurunuz alınmıştır! Başvuru Kodunuz: ${data.reference_code}`,
            true
          );
          appForm.reset();
          loadStats();
          await fetchCsrf();
        } else {
          showAlert(appAlert, data.error || 'Başvuru gönderilemedi.', false);
        }
      } catch {
        showAlert(appAlert, 'Sunucuya bağlanılamadı. Lütfen daha sonra tekrar deneyin.', false);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  const contactForm = document.getElementById('contactForm');
  const contactAlert = document.getElementById('contactAlert');
  if (contactForm) {
    contactForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!csrfToken) await fetchCsrf();

      const submitBtn = contactForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      const fd = new FormData(contactForm);
      const payload = {
        full_name: fd.get('full_name'),
        email: fd.get('email'),
        subject: fd.get('subject'),
        message: fd.get('message'),
        website: fd.get('website')
      };

      try {
        const res = await fetch('/api/contact', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken
          },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          showAlert(contactAlert, data.message, true);
          contactForm.reset();
          await fetchCsrf();
        } else {
          showAlert(contactAlert, data.error || 'Mesaj gönderilemedi.', false);
        }
      } catch {
        showAlert(contactAlert, 'Sunucuya bağlanılamadı.', false);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }
});
