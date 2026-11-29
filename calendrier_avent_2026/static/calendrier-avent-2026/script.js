window.addEventListener("DOMContentLoaded", () => {
    const screenFlash = document.getElementById('screenFlash');
    const popupOverlay = document.getElementById('popupOverlay');
    const giftToggle = document.getElementById('gift-toggle');
    const snowToggle = document.getElementById('snow-toggle');
    const tinySwitches = document.querySelectorAll('.tiny-switch');

    const allScenes = Array.from(document.querySelectorAll('.scene'));

    // Détermine si le DOM actuel est bien celui du calendrier
    const isCalendarPage = allScenes.length > 0;

    // Utilise l'URL de base du calendrier (à adapter selon ton routing, ex: '/' ou '/calendrier')
    const calendarUrl = isCalendarPage ? window.location.href : '/';
    const initialBodyClass = document.body.className;

    const OPENED_GIFTS_KEY = "opened-gifts";
    const OPENED_CLASS = "is-open";

    function getOpenedGifts() {
        try {
            return JSON.parse(localStorage.getItem(OPENED_GIFTS_KEY)) || [];
        } catch {
            return [];
        }
    }

    function markGiftAsOpened(day) {
        const dayNum = parseInt(day, 10);
        if (!dayNum || isNaN(dayNum)) return;

        const opened = getOpenedGifts();
        if (!opened.includes(dayNum)) {
            opened.push(dayNum);
            localStorage.setItem(OPENED_GIFTS_KEY, JSON.stringify(opened));
        }

        const targetScene = allScenes.find(s => parseInt(s.dataset.day, 10) === dayNum);
        if (targetScene) {
            targetScene.classList.add(OPENED_CLASS);
        }
    }

    // Détecte si l'utilisateur ouvre directement la page d'un cadeau (sans passer par le calendrier)
    if (!isCalendarPage && !document.body.classList.contains('not-found') && !document.body.classList.contains('too-early')) {
        const mainEl = document.querySelector('main');
        const directDay = document.body.dataset.day
            || mainEl?.dataset.day
            || window.location.pathname.match(/(\d+)(?!.*\d)/)?.[1];

        if (directDay) {
            markGiftAsOpened(directDay);
        }
    }

    // On n'écrase l'état initial que si on est sur le calendrier
    if (isCalendarPage) {
        history.replaceState({ view: 'calendar' }, '', calendarUrl);
    }

    let sequenceTimers = [];

    function clearSequenceTimers() {
        sequenceTimers.forEach((id) => clearTimeout(id));
        sequenceTimers = [];
    }

    function setupGiftScenes() {
        const openedGifts = getOpenedGifts();

        allScenes.forEach((scene, index) => {
            const day = parseInt(scene.dataset.day, 10) || index + 1;
            scene.dataset.day = day;
            scene.isHovered = false;

            if (openedGifts.includes(day)) {
                scene.classList.add(OPENED_CLASS);
            }

            // Gestion du clic (verrouillé ou ouverture avec halo blanc)
            scene.addEventListener('click', async e => {
                e.preventDefault();
                if (scene.dataset.locked === 'true') {
                    scene.classList.remove('is-locked-shake');
                    void scene.offsetWidth;
                    scene.classList.add('is-locked-shake');

                    clearTimeout(scene._shakeTimer);
                    scene._shakeTimer = setTimeout(() => {
                        scene.classList.remove('is-locked-shake');
                    }, 850);
                }

                let canDisplay = false;
                let displayContent = () => {};
                let isAnimationFinished = false;
                let onAnimationEnd = () => {};

                if (scene.dataset.locked !== 'true') {
                    clearSequenceTimers();
                    scene.classList.remove('is-closing-high');
                    scene.classList.add('is-open');

                    // Saut joyeux à l'ouverture
                    scene.classList.remove('is-opening-jump');
                    void scene.offsetWidth;
                    scene.classList.add('is-opening-jump');
                    clearTimeout(scene._openJumpTimer);
                    scene._openJumpTimer = setTimeout(() => {
                        scene.classList.remove('is-opening-jump');
                    }, 560);

                    const rect = scene.getBoundingClientRect();
                    const x = rect.left + rect.width / 2;
                    const y = rect.top + rect.height * 0.42;

                    const maxDistX = Math.max(x, window.innerWidth - x);
                    const maxDistY = Math.max(y, window.innerHeight - y);

                    const distanceToFarthestCorner = Math.hypot(maxDistX, maxDistY);
                    // Rayon de base = 200px, cœur opaque jusqu'à 12% = 24px -> on divise par 24
                    const idealScale = Math.ceil(distanceToFarthestCorner / 24);

                    screenFlash.style.setProperty('--flash-x', `${x}px`);
                    screenFlash.style.setProperty('--flash-y', `${y}px`);
                    screenFlash.style.setProperty('--flash-scale', idealScale);

                    screenFlash.classList.remove('is-flashing');
                    screenFlash.classList.remove('hiding');

                    sequenceTimers.push(setTimeout(() => {
                        screenFlash.classList.remove('is-flashing');
                        void screenFlash.offsetWidth;
                        screenFlash.classList.add('is-flashing');
                    }, 450));

                    sequenceTimers.push(setTimeout(() => {
                        // On vide l'écran au pic du flash (même si le fetch n'est pas fini)
                        const calendarMain = document.querySelector('main');
                        if (calendarMain) calendarMain.style.display = "none";
                        tinySwitches.forEach(sw => sw.style.display = 'none');

                        canDisplay = true;
                        displayContent();
                        screenFlash.classList.add('hiding');
                        isAnimationFinished = true;
                        onAnimationEnd();
                    }, 450 + 1000));

                    sequenceTimers.push(setTimeout(() => {
                        screenFlash.classList.remove('is-flashing');
                        screenFlash.classList.remove('hiding');
                    }, 450 + 1000 + 500));

                    window.disableSnow();
                } else {
                    canDisplay = true;
                }

                try {
                    const response = await fetch(scene.href);
                    if (!response.ok) throw new Error(`Erreur HTTP : ${response.status}`);

                    const html = await response.text();
                    const doc = new DOMParser().parseFromString(html, 'text/html');

                    // Création du nouveau <main> séparé
                    const newMain = document.createElement('main');
                    const fetchedMain = doc.querySelector('main');
                    newMain.innerHTML = fetchedMain ? fetchedMain.innerHTML : doc.body.innerHTML;
                    newMain.style.opacity = "0";
                    newMain.style.pointerEvents = "none";

                    const calendarMain = document.querySelector('main');
                    const isBlockedOrMissing = doc.body.classList.contains('not-found') || doc.body.classList.contains('too-early');

                    // Cas 404 ou "trop tôt" : on ajoute les classes "popup" et "no-day-title" et on l'ajoute par-dessus
                    if (isBlockedOrMissing) {
                        newMain.className = doc.body.className;
                        newMain.classList.add('popup', 'no-day-title');

                        const closeBtn = document.createElement("button");
                        closeBtn.type = "button";
                        closeBtn.className = "close-btn";
                        closeBtn.title = "Fermer";
                        closeBtn.addEventListener("click", () => closePopup(newMain));
                        newMain.appendChild(closeBtn);
                    }
                    calendarMain.after(newMain);

                    displayContent = () => {
                        displayContent = () => {};

                        if (!isBlockedOrMissing) {
                            markGiftAsOpened(day);
                        }

                        if (window.location.href !== scene.href) {
                            history.pushState({ view: 'gift', url: scene.href }, '', scene.href);
                        }

                        if (newMain.classList.contains('popup')) {
                            calendarMain.style.display = "";
                            tinySwitches.forEach(sw => sw.style.display = '');
                            openPopup(newMain);
                            window.enableSnow();
                        } else {
                            document.body.className = doc.body.className;
                        }

                        newMain.style.opacity = "";
                        newMain.style.pointerEvents = "";
                    };

                    if (canDisplay)
                        displayContent();
                } catch (err) {
                    console.error('Impossible de charger le contenu du cadeau :', err);
                }
            });

            // Pause propre de l'animation de saut au survol du cadeau du jour
            const jumpEl = scene.querySelector('.gift-jump');
            if (jumpEl) {
                scene.addEventListener('mouseenter', () => {
                    scene.isHovered = true;
                    if (!scene.classList.contains('is-today')) return;

                    const anim = jumpEl.getAnimations()[0];
                    if (!anim || (anim.currentTime % 2000) < 1160) {
                        scene.classList.add('no-jump');
                    }
                });

                scene.addEventListener('mouseleave', () => {
                    scene.isHovered = false;
                    if (!scene.classList.contains('is-today')) return;

                    scene.classList.remove('no-jump');
                });

                jumpEl.addEventListener('animationiteration', () => {
                    if (scene.isHovered && scene.classList.contains('is-today')) {
                        scene.classList.add('no-jump');
                    }
                });
            }
        });
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
        localStorage.setItem("gift-jump-animation", "0");
        localStorage.setItem("snow-storm-animation", "0");
    }

    if (giftToggle) {
        function handleGiftToggle() {
            localStorage.setItem("gift-jump-animation", giftToggle.checked ? "1" : "0");
            if (giftToggle.checked) {
                document.body.classList.remove('no-jump-anim');
            } else {
                let toWait = 0;
                // Pause propre de l'animation de saut
                const jumpEls = document.querySelectorAll('.scene:not(.no-jump, .is-open, .is-locked-state) .gift-jump');
                jumpEls.forEach(jumpEl => {
                    const anim = jumpEl.getAnimations()[0];
                    if (anim && anim.currentTime % 2000 >= 1160) {
                        toWait++;
                        jumpEl.addEventListener("animationiteration", () => {
                            if (--toWait == 0) document.body.classList.add('no-jump-anim');
                        }, { once: true });
                    }
                });
                if (!toWait)
                    document.body.classList.add('no-jump-anim');
            }
        }
        giftToggle.addEventListener('change', handleGiftToggle);
        giftToggle.checked = localStorage.getItem("gift-jump-animation") != "0";
        handleGiftToggle();
    }

    if (snowToggle) {
        function handleSnowToggle() {
            localStorage.setItem("snow-storm-animation", snowToggle.checked ? "1" : "0");
            if (snowToggle.checked) {
                window.enableSnowStorm();
            } else {
                window.disableSnowStorm();
            }
        }
        snowToggle.addEventListener('change', handleSnowToggle);
        snowToggle.checked = localStorage.getItem("snow-storm-animation") != "0";
        handleSnowToggle();
    }

    setupGiftScenes();

    function openPopup(popup) {
        popup.classList.add('active');
        popupOverlay.classList.add('active');
        document.body.classList.add('no-scroll');
    }

    function closePopup(popup = document.querySelector('main.popup.active'), fromPopState = false) {
        if (!popup) return;
        popup.classList.remove('active');
        popupOverlay.classList.remove('active');
        document.body.classList.remove('no-scroll');

        // Supprime le <main> de la popup du DOM après la transition pour éviter les doublons
        setTimeout(() => popup.remove(), 300);

        // Si l'utilisateur ferme via la croix/Escape/Overlay, on revient à l'URL du calendrier
        if (!fromPopState && window.location.href !== calendarUrl) {
            history.pushState({ view: 'calendar' }, '', calendarUrl);
        }
    }

    if (popupOverlay) {
        popupOverlay.addEventListener('click', (event) => {
            if (event.target == popupOverlay) closePopup();
        });

        document.addEventListener('keydown', (event) => {
            if (event.key == 'Escape' && popupOverlay.classList.contains('active')) closePopup();
        });
    }

    window.addEventListener('popstate', (event) => {
        clearSequenceTimers();

        // Si on a actualisé sur une page cadeau, le DOM du calendrier n'existe pas : on recharge
        if (!isCalendarPage) {
            window.location.reload();
            return;
        }

        screenFlash.classList.remove('is-flashing', 'hiding');

        const calendarMain = document.querySelector('main');
        const activePopup = document.querySelector('main.popup.active');
        const extraMains = document.querySelectorAll('main:not(:first-of-type)');

        // Cas A : Retour vers le calendrier principal
        if (!event.state || event.state.view === 'calendar') {
            if (activePopup) {
                closePopup(activePopup, true);
            }
            // Nettoie les éventuels <main> de cadeaux ouverts précédemment
            extraMains.forEach(m => m.remove());

            document.body.className = initialBodyClass;
            if (calendarMain) calendarMain.style.display = '';
            tinySwitches.forEach(sw => sw.style.display = '');
            window.enableSnow();
            return;
        }

        // Cas B : Bouton "Suivant" vers un cadeau déjà visité
        if (event.state.view === 'gift' && event.state.url) {
            const targetScene = allScenes.find(s => s.href === event.state.url);
            if (targetScene) {
                targetScene.click();
            } else {
                window.location.reload();
            }
        }
    });
});
