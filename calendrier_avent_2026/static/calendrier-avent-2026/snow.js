/**
 * Effet visuel Canvas haute performance (120+ FPS) :
 * - Flocons cristallins à 6 branches pré-rendus en mémoire
 * - Champ de force répulsif autour du curseur ET de l'élément HTML actuellement focalisé (Tab / clic)
 * - Cycle météorologique dynamique alternant temps calme et tempêtes de neige venteuses
 */
window.addEventListener("DOMContentLoaded", function () {
  // 1. Création et configuration du Canvas plein écran
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { alpha: true });
  Object.assign(canvas.style, {
    position: "fixed",
    top: "0",
    left: "0",
    width: "100vw",
    height: "100vh",
    pointerEvents: "none",
    zIndex: "9999"
  });
  document.body.appendChild(canvas);

  let dpr = window.devicePixelRatio || 1;
  const resize = () => {
    dpr = window.devicePixelRatio || 1;
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  window.addEventListener("resize", resize);
  resize();

  // 2. Configuration générale
  const config = {
    // Flocons de neige (base et tempête)
    baseSnowCount: 65,
    stormSnowCount: 240, // Nombre maximal de flocons pendant une tempête
    snowMinRadius: 5,
    snowMaxRadius: 15,
    snowMinSpeed: 35,
    snowMaxSpeed: 105,

    // Répulsion (souris & élément focus)
    mouseRepelRadius: 130,     // Rayon d'action autour de la souris (px)
    mouseRepelStrength: 850,   // Force d'écartement de la souris
    focusRepelPadding: 45,     // Marge de répulsion autour de l'élément focus (px)
    focusRepelStrength: 750,   // Force d'écartement de l'élément focus
    repelFriction: 0.90,       // Amortissement du mouvement d'esquive

    // Tempêtes de neige périodiques
    calmMinDuration: 14000,    // Durée min d'un temps calme (ms)
    calmMaxDuration: 28000,    // Durée max d'un temps calme (ms)
    stormMinDuration: 7000,    // Durée min d'une tempête (ms)
    stormMaxDuration: 13000,   // Durée max d'une tempête (ms)
    stormMaxWindX: 380,        // Vitesse horizontale du vent en tempête (px/s)
    stormSpeedMultiplier: 2.3  // Accélération verticale de la chute en tempête
  };

  // Utilitaires mathématiques
  const rand = (min, max) => Math.random() * (max - min) + min;
  const lerp = (a, b, t) => a + (b - a) * t;

  // 3. Pré-rendu d'un flocon cristallin à 6 branches (Snowflake Sprite)
  const snowSpriteSize = 64;
  const snowCanvas = document.createElement("canvas");
  snowCanvas.width = snowSpriteSize * dpr;
  snowCanvas.height = snowSpriteSize * dpr;
  const snowCtx = snowCanvas.getContext("2d");
  snowCtx.scale(dpr, dpr);

  const drawSnowflakeCrystal = (c, cx, cy, r) => {
    c.save();
    c.translate(cx, cy);
    c.strokeStyle = "rgba(255, 255, 255, 0.95)";
    c.shadowColor = "rgba(255, 255, 255, 0.6)";
    c.shadowBlur = 4;
    c.lineCap = "round";
    c.lineWidth = 2;

    for (let i = 0; i < 6; i++) {
      c.rotate(Math.PI / 3);

      // Tige principale
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, -r);
      c.stroke();

      // Premiers chevrons
      c.beginPath();
      c.moveTo(0, -r * 0.45);
      c.lineTo(-r * 0.28, -r * 0.7);
      c.moveTo(0, -r * 0.45);
      c.lineTo(r * 0.28, -r * 0.7);
      c.stroke();

      // Seconds chevrons
      c.beginPath();
      c.moveTo(0, -r * 0.72);
      c.lineTo(-r * 0.18, -r * 0.88);
      c.moveTo(0, -r * 0.72);
      c.lineTo(r * 0.18, -r * 0.88);
      c.stroke();
    }
    c.restore();
  };

  drawSnowflakeCrystal(snowCtx, snowSpriteSize / 2, snowSpriteSize / 2, 24);

  // 4. Système météorologique (Gestion des tempêtes de neige)
  const weather = {
    snowEnabled: true,      // Active ou désactive globalement la chute de neige
    stormsEnabled: true,    // Autorise ou interdit le déclenchement des tempêtes
    isStorm: false,
    intensity: 0,           // 0 = temps calme, 1 = tempête maximale (transition fluide)
    windDirection: 1,       // 1 = vent vers la droite, -1 = vent vers la gauche
    nextChangeTime: performance.now() + rand(config.calmMinDuration, config.calmMaxDuration)
  };

  /**
   * Désactive totalement la neige : les flocons visibles finissent de tomber hors de l'écran
   * sans en générer de nouveaux, puis la boucle de rendu se met en pause automatiquement.
   */
  window.disableSnow = () => {
    weather.snowEnabled = false;
    weather.isStorm = false;

    // Désactive immédiatement les flocons encore au-dessus de l'écran pour qu'aucun n'apparaisse après l'appel
    for (let i = 0; i < snowflakes.length; i++) {
      const f = snowflakes[i];
      if (f.active && f.y + f.radius * 2 < 0) {
        f.active = false;
      }
    }
  };

  /**
   * Réactive la chute de neige et relance la boucle de rendu si elle était en veille.
   */
  window.enableSnow = () => {
    if (weather.snowEnabled) return;

    weather.snowEnabled = true;
    weather.isStorm = false;
    weather.nextChangeTime = performance.now() + rand(config.calmMinDuration, config.calmMaxDuration);

    if (!isLoopRunning) {
      isLoopRunning = true;
      lastFrameTime = performance.now();
      requestAnimationFrame(render);
    }
  };

  /**
   * Désactive le mode tempête de neige et ramène progressivement le temps au calme.
   */
  window.disableSnowStorm = () => {
    weather.stormsEnabled = false;
    weather.isStorm = false;
  };

  /**
   * Réautorise les tempêtes de neige dans le cycle normal (sans en déclencher une immédiatement).
   */
  window.enableSnowStorm = () => {
    if (!weather.stormsEnabled) {
      weather.stormsEnabled = true;
      weather.isStorm = false;
      weather.nextChangeTime = performance.now() + rand(config.calmMinDuration, config.calmMaxDuration);
    }
  };

  const updateWeather = (now, dt) => {
    if (!weather.snowEnabled || !weather.stormsEnabled) {
      weather.isStorm = false;
    } else if (now >= weather.nextChangeTime) {
      weather.isStorm = !weather.isStorm;
      if (weather.isStorm) {
        weather.windDirection = Math.random() < 0.5 ? 1 : -1;
        weather.nextChangeTime = now + rand(config.stormMinDuration, config.stormMaxDuration);
      } else {
        weather.nextChangeTime = now + rand(config.calmMinDuration, config.calmMaxDuration);
      }
    }

    const targetIntensity = weather.isStorm ? 1 : 0;
    const transitionSpeed = 0.45 * dt;
    if (weather.intensity < targetIntensity) {
      weather.intensity = Math.min(targetIntensity, weather.intensity + transitionSpeed);
    } else if (weather.intensity > targetIntensity) {
      weather.intensity = Math.max(targetIntensity, weather.intensity - transitionSpeed);
    }
  };

  // 5. Initialisation du pool de flocons (jusqu'à stormSnowCount)
  const createSnowflake = (initialSpread = false) => {
    const radius = rand(config.snowMinRadius, config.snowMaxRadius);
    const depthRatio = (radius - config.snowMinRadius) / (config.snowMaxRadius - config.snowMinRadius);
    return {
      x: rand(0, window.innerWidth),
      y: initialSpread ? rand(-window.innerHeight, window.innerHeight) : -radius * 2,
      radius,
      depthRatio,
      baseVy: config.snowMinSpeed + depthRatio * (config.snowMaxSpeed - config.snowMinSpeed),
      repelVx: 0,
      repelVy: 0,
      rotation: rand(0, Math.PI * 2),
      vRot: rand(-0.8, 0.8),
      swayAmplitude: rand(15, 45),
      swayFrequency: rand(0.8, 2.0),
      swayOffset: rand(0, Math.PI * 2),
      opacity: 0.4 + depthRatio * 0.6
    };
  };

  const snowflakes = Array.from({ length: config.stormSnowCount }, (_, index) => {
    const flake = createSnowflake(true);
    flake.active = index < config.baseSnowCount;
    return flake;
  });

  // 6. Suivi de la souris et de l'élément HTML focalisé (focus)
  const activeCursor = { x: -9999, y: -9999, isActive: false };

  let focusedRect = null;

  const updateFocusedElementRect = () => {
    const el = document.activeElement;
    if (
      el &&
      el !== document.body &&
      el !== document.documentElement &&
      typeof el.getBoundingClientRect === "function"
    ) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        focusedRect = rect;
        return;
      }
    }
    focusedRect = null;
  };

  window.addEventListener("focusin", updateFocusedElementRect, { passive: true });
  window.addEventListener("focusout", () => { focusedRect = null; }, { passive: true });
  window.addEventListener("scroll", updateFocusedElementRect, { passive: true });

  const resetPointerTracking = () => {
    activeCursor.isActive = false;
  };

  const handleOnMove = e => {
    if (!e) return;
    // Mise à jour de la position de répulsion du curseur
    activeCursor.x = e.clientX;
    activeCursor.y = e.clientY;
    activeCursor.isActive = true;
  };

  window.addEventListener("mousemove", handleOnMove, { passive: true });
  window.addEventListener("mouseenter", handleOnMove, { passive: true });
  window.addEventListener("touchmove", e => handleOnMove(e.touches[0]), { passive: true });
  window.addEventListener("touchstart", e => handleOnMove(e.touches[0]), { passive: true });
  window.addEventListener("touchend", resetPointerTracking, { passive: true });
  window.addEventListener("blur", resetPointerTracking, { passive: true });
  document.addEventListener("mouseleave", resetPointerTracking);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) resetPointerTracking();
  });

  // 7. Boucle de rendu unique (120+ fps)
  let lastFrameTime = performance.now();
  let isLoopRunning = true;

  const render = now => {
    const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
    const elapsedSec = now / 1000;
    lastFrameTime = now;

    updateWeather(now, dt);
    if (document.activeElement && document.activeElement !== document.body) {
      updateFocusedElementRect();
    }

    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    const targetActiveCount = weather.snowEnabled
      ? Math.round(lerp(config.baseSnowCount, config.stormSnowCount, weather.intensity))
      : 0;
    const speedMult = weather.snowEnabled
      ? lerp(1, config.stormSpeedMultiplier, weather.intensity)
      : 4.5;
    const windGust = Math.sin(elapsedSec * 2.5) * 0.25 + 0.85;
    const currentWindX =
      weather.intensity * weather.windDirection * config.stormMaxWindX * windGust;

    // --- A. Rendu et physique des flocons ---
    ctx.globalCompositeOperation = "source-over";
    const screenW = window.innerWidth;
    const screenH = window.innerHeight;
    let activeFlakesRemaining = 0;

    for (let i = 0; i < snowflakes.length; i++) {
      const f = snowflakes[i];
      const shouldBeActive = i < targetActiveCount;

      if (!f.active) {
        if (shouldBeActive) {
          f.active = true;
          if (Math.abs(currentWindX) > 80 && Math.random() < 0.45) {
            f.x = currentWindX > 0 ? -f.radius * 2 : screenW + f.radius * 2;
            f.y = rand(0, screenH * 0.85);
          } else {
            f.x = rand(0, screenW);
            f.y = -f.radius * 2;
          }
          f.repelVx = 0;
          f.repelVy = 0;
        } else {
          continue;
        }
      }

      // 1. Mouvement naturel + vent de tempête
      const windFactor = 0.65 + f.depthRatio * 0.55;
      f.x += currentWindX * windFactor * dt;
      f.y += f.baseVy * speedMult * dt;

      const stormSpin = weather.intensity * weather.windDirection * 2.5;
      f.rotation += (f.vRot + stormSpin) * dt;

      const swayScale = lerp(1, 0.35, weather.intensity);
      const swayX = Math.sin(elapsedSec * f.swayFrequency + f.swayOffset) * f.swayAmplitude * swayScale;
      const visualX = f.x + swayX;
      const visualY = f.y;

      // 2. Répulsion autour de la souris / doigt
      if (activeCursor.isActive) {
        const dx = visualX - activeCursor.x;
        const dy = visualY - activeCursor.y;
        const dist = Math.hypot(dx, dy);

        if (dist < config.mouseRepelRadius && dist > 0.001) {
          const force = Math.pow(1 - dist / config.mouseRepelRadius, 1.5) * config.mouseRepelStrength;
          f.repelVx += (dx / dist) * force * dt;
          f.repelVy += (dy / dist) * force * dt;
        }
      }

      // 3. Répulsion autour de l'élément HTML actuellement focus
      if (focusedRect) {
        const pad = config.focusRepelPadding;
        const closestX = Math.max(focusedRect.left, Math.min(visualX, focusedRect.right));
        const closestY = Math.max(focusedRect.top, Math.min(visualY, focusedRect.bottom));

        let dx = visualX - closestX;
        let dy = visualY - closestY;
        let dist = Math.hypot(dx, dy);

        if (dist === 0) {
          const centerX = (focusedRect.left + focusedRect.right) * 0.5;
          const centerY = (focusedRect.top + focusedRect.bottom) * 0.5;
          dx = visualX - centerX;
          dy = visualY - centerY;
          dist = Math.hypot(dx, dy) || 1;
          f.repelVx += (dx / dist) * config.focusRepelStrength * 1.5 * dt;
          f.repelVy += (dy / dist) * config.focusRepelStrength * 1.5 * dt;
        } else if (dist < pad) {
          const force = Math.pow(1 - dist / pad, 1.4) * config.focusRepelStrength;
          f.repelVx += (dx / dist) * force * dt;
          f.repelVy += (dy / dist) * force * dt;
        }
      }

      // Application et amortissement de la vélocité de répulsion
      f.x += f.repelVx * dt;
      f.y += f.repelVy * dt;
      const damping = Math.pow(config.repelFriction, dt * 60);
      f.repelVx *= damping;
      f.repelVy *= damping;

      // 4. Réinitialisation / recyclage aux bords de l'écran
      const margin = f.radius * 3;
      const isOutBottom = f.y > screenH + margin;
      const isOutLeft = f.x < -margin * 2;
      const isOutRight = f.x > screenW + margin * 2;

      if (isOutBottom || isOutLeft || isOutRight) {
        if (!shouldBeActive) {
          f.active = false;
          continue;
        }

        f.repelVx = 0;
        f.repelVy = 0;

        if (isOutLeft) {
          f.x = screenW + margin;
          f.y = rand(-margin, screenH);
        } else if (isOutRight) {
          f.x = -margin;
          f.y = rand(-margin, screenH);
        } else {
          const windOffset = currentWindX * 0.6;
          f.x = rand(Math.min(0, -windOffset), Math.max(screenW, screenW - windOffset));
          f.y = -margin;
        }
      }

      // 5. Dessin du flocon
      activeFlakesRemaining++;
      const drawSize = f.radius * 2.5;
      ctx.save();
      ctx.globalAlpha = f.opacity;
      ctx.translate(f.x + swayX, f.y);
      ctx.rotate(f.rotation);
      ctx.drawImage(
        snowCanvas,
        -drawSize / 2,
        -drawSize / 2,
        drawSize,
        drawSize
      );
      ctx.restore();
    }

    ctx.globalAlpha = 1;

    // Met en veille la boucle CPU/GPU une fois tous les flocons sortis de l'écran
    if (!weather.snowEnabled && activeFlakesRemaining === 0) {
      isLoopRunning = false;
      return;
    }

    requestAnimationFrame(render);
  };

  requestAnimationFrame(render);

  // 8. Conservation de votre logique ".ajd"
  let today = document.querySelector(".ajd");
  if (!today) return;
  today.classList.add("magic");
  for (let i = 0; i < 8; i++) {
    let star = document.createElement("div");
    star.className = "magic-star";
    today.appendChild(star);
  }
});
