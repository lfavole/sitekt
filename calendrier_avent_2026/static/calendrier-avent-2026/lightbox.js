/**
 * Script Lightbox autonome avec animation FLIP via Web Animations API
 * - 100% compatible CSP stricte (aucune manipulation de element.style)
 * - Accélération matérielle GPU (transform: translate + scale)
 * - Supporte les balises <img> et les éléments [role="img"] avec background-image
 * - Gestion complète de object-fit / background-size et object-position / background-position
 */
(() => {
    'use strict';

    /**
     * Initialise les composants, calculs et écouteurs d'événements de la Lightbox
     */
    const init = () => {
        // Configuration globale
        const padding = 16; // Marge intérieure autour de l'image agrandie (en pixels)
        const animationDuration = 350; // Durée de l'animation en ms
        const easing = 'cubic-bezier(0.2, 0.9, 0.3, 1)'; // Courbe d'accélération fluide
        const targetSelector = 'img:not(.no-lightbox, .lb-clone), [role="img"]:not(.no-lightbox, .lb-clone)';

        // Variables d'état
        let isAnimating = false;
        let originalElement = null;
        let currentImageMeta = null; // Stocke { src, alt, naturalWidth, naturalHeight }
        let currentTargetRect = null;

        // Récupération des éléments DOM de la Lightbox
        const overlay = document.getElementById("lightboxOverlay");
        const activeClone = document.getElementById("lightboxClone");
        const closeBtn = document.getElementById("lightboxCloseBtn");

        // Arrêter l'initialisation si la structure HTML est absente de la page
        if (!overlay || !activeClone || !closeBtn) return;

        /**
         * Extrait l'URL propre depuis la propriété CSS backgroundImage
         * @param {string} bgImage - Valeur de getComputedStyle(el).backgroundImage
         * @returns {string|null} L'URL de l'image ou null
         */
        const extractBackgroundUrl = (bgImage) => {
            if (!bgImage || bgImage === 'none') return null;
            const match = bgImage.match(/url\(["']?(.*?)["']?\)/);
            return match ? match[1] : null;
        };

        /**
         * Récupère les métadonnées (URL, texte alternatif, dimensions naturelles) d'un <img> ou [role="img"]
         * @param {HTMLElement} el - L'élément cliqué
         * @returns {Promise<Object|null>} { src, alt, naturalWidth, naturalHeight }
         */
        const resolveImageMeta = (el) => {
            if (el.tagName === 'IMG') {
                const src = el.currentSrc || el.src;
                if (!src) return Promise.resolve(null);
                return Promise.resolve({
                    src,
                    alt: el.alt || '',
                    naturalWidth: el.naturalWidth || el.width || 800,
                    naturalHeight: el.naturalHeight || el.height || 600
                });
            }

            // Cas d'un élément [role="img"] avec background-image
            const style = window.getComputedStyle(el);
            const src = extractBackgroundUrl(style.backgroundImage);
            if (!src) return Promise.resolve(null);

            const alt = el.getAttribute('aria-label') || el.title || '';

            // Précharger l'image en mémoire pour connaître ses vraies dimensions naturelles
            return new Promise((resolve) => {
                const probe = new Image();
                probe.onload = () => {
                    resolve({
                        src,
                        alt,
                        naturalWidth: probe.naturalWidth || 800,
                        naturalHeight: probe.naturalHeight || 600
                    });
                };
                probe.onerror = () => {
                    const box = el.getBoundingClientRect();
                    resolve({
                        src,
                        alt,
                        naturalWidth: box.width || 800,
                        naturalHeight: box.height || 600
                    });
                };
                probe.src = src;
            });
        };

        /**
         * Calcule les dimensions et la position réelles de l'image rendue à l'intérieur de sa boîte
         * Gère object-fit/object-position (pour <img>) et background-size/background-position (pour [role="img"])
         * @param {HTMLElement} el - L'élément source
         * @param {Object} meta - Métadonnées { naturalWidth, naturalHeight }
         * @returns {Object} Coordonnées réelles { top, left, width, height }
         */
        const getRenderedImageRect = (el, meta) => {
            const box = el.getBoundingClientRect();
            const natW = meta.naturalWidth || box.width;
            const natH = meta.naturalHeight || box.height;

            if (!natW || !natH || !box.width || !box.height) {
                return { top: box.top, left: box.left, width: box.width, height: box.height };
            }

            const style = window.getComputedStyle(el);
            const isImg = el.tagName === 'IMG';

            // Normaliser le mode de redimensionnement (cover, contain, fill, none, scale-down)
            let fit = 'fill';
            if (isImg) {
                fit = style.objectFit || 'fill';
            } else {
                const bgSize = style.backgroundSize || 'auto';
                if (bgSize === 'cover' || bgSize === 'contain') {
                    fit = bgSize;
                } else if (bgSize === '100% 100%') {
                    fit = 'fill';
                } else if (bgSize === 'auto') {
                    fit = 'none';
                }
            }

            if (fit === 'fill') {
                return { top: box.top, left: box.left, width: box.width, height: box.height };
            }

            const boxRatio = box.width / box.height;
            const natRatio = natW / natH;
            let width = box.width;
            let height = box.height;

            if (fit === 'contain' || (fit === 'scale-down' && (natW > box.width || natH > box.height))) {
                if (natRatio > boxRatio) {
                    height = box.width / natRatio;
                } else {
                    width = box.height * natRatio;
                }
            } else if (fit === 'cover') {
                if (natRatio > boxRatio) {
                    width = box.height * natRatio;
                } else {
                    height = box.width / natRatio;
                }
            } else if (fit === 'none' || fit === 'scale-down') {
                width = natW;
                height = natH;
            }

            // Calculer le décalage selon object-position ou background-position
            const rawPos = isImg ? style.objectPosition : style.backgroundPosition;
            const posParts = (rawPos || '50% 50%').split(' ');
            const parsePos = (val, boxDim, imgDim) => {
                if (!val) return (boxDim - imgDim) * 0.5;
                if (val.endsWith('%')) return (boxDim - imgDim) * (parseFloat(val) / 100);
                return parseFloat(val) || 0;
            };

            const offsetX = parsePos(posParts[0], box.width, width);
            const offsetY = parsePos(posParts[1] || posParts[0], box.height, height);

            return {
                top: box.top + offsetY,
                left: box.left + offsetX,
                width,
                height
            };
        };

        /**
         * Calcule les dimensions et la position finale optimale au centre de l'écran
         * @param {Object} meta - Métadonnées { naturalWidth, naturalHeight }
         * @returns {Object} Coordonnées { top, left, width, height }
         */
        const calculateTargetRect = (meta) => {
            const viewportWidth = window.innerWidth;
            const viewportHeight = window.innerHeight;

            // Espace disponible en tenant compte des marges
            const maxWidth = Math.max(100, viewportWidth - padding * 2);
            const maxHeight = Math.max(100, viewportHeight - padding * 2);

            const naturalWidth = meta.naturalWidth || 800;
            const naturalHeight = meta.naturalHeight || 600;
            const ratio = naturalWidth / naturalHeight;

            let targetWidth = maxWidth;
            let targetHeight = targetWidth / ratio;

            // Si la hauteur dépasse l'espace disponible, on ajuste par rapport à la hauteur
            if (targetHeight > maxHeight) {
                targetHeight = maxHeight;
                targetWidth = targetHeight * ratio;
            }

            // Empêcher l'image d'être affichée plus grande que sa résolution réelle
            if (targetWidth > naturalWidth) {
                targetWidth = naturalWidth;
                targetHeight = naturalHeight;
            }

            // Centrage parfait dans la fenêtre
            const targetLeft = (viewportWidth - targetWidth) / 2;
            const targetTop = (viewportHeight - targetHeight) / 2;

            return {
                top: targetTop,
                left: targetLeft,
                width: targetWidth,
                height: targetHeight
            };
        };

        /**
         * Génère la chaîne transform permettant d'aligner le clone sur un rectangle donné
         */
        const getTransformForRect = (rect, targetRect) => {
            const scaleX = rect.width / targetRect.width;
            const scaleY = rect.height / targetRect.height;
            return `translate(${rect.left}px, ${rect.top}px) scale(${scaleX}, ${scaleY})`;
        };

        /**
         * Applique la position et la taille du clone sans violer la CSP (via Web Animations)
         */
        const applyCloneGeometry = (rect, transformStr) => {
            activeClone.animate(
                [{
                    width: `${rect.width}px`,
                    height: `${rect.height}px`,
                    transform: transformStr
                }],
                { duration: 0, fill: 'forwards' }
            );
        };

        /**
         * Écouteur de fermeture au clic sur l'arrière-plan ou le bouton fermer
         */
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay || closeBtn.contains(e.target)) {
                closeLightbox();
            }
        });

        /**
         * Gère la fermeture avec la touche Échap
         */
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeLightbox();
        });

        /**
         * Recentre et redimensionne l'image instantanément si la fenêtre est redimensionnée
         */
        window.addEventListener('resize', () => {
            if (!activeClone || !originalElement || !currentImageMeta || isAnimating) return;
            currentTargetRect = calculateTargetRect(currentImageMeta);
            applyCloneGeometry(
                currentTargetRect,
                `translate(${currentTargetRect.left}px, ${currentTargetRect.top}px) scale(1, 1)`
            );
        });

        /**
         * Ouvre l'image en mode Lightbox avec animation FLIP depuis sa position d'origine
         * @param {HTMLElement} el - L'élément cliqué (<img> ou [role="img"])
         */
        const openLightbox = async (el) => {
            if (isAnimating) return;
            isAnimating = true;

            // Récupérer la source et les vraies dimensions naturelles de l'image
            const meta = await resolveImageMeta(el);
            if (!meta) {
                isAnimating = false;
                return;
            }

            originalElement = el;
            currentImageMeta = meta;

            // 1. First : récupérer la géométrie exacte de l'image rendue (avec object-fit / background-size)
            const startRect = getRenderedImageRect(el, meta);

            // 2. Last : calculer les dimensions et la position finale au centre
            currentTargetRect = calculateTargetRect(meta);

            // Copier la source et le texte alternatif vers le clone <img>
            activeClone.src = meta.src;
            activeClone.alt = meta.alt;

            // 3. Invert : calculer les transformations de départ et d'arrivée
            const startTransform = getTransformForRect(startRect, currentTargetRect);
            const endTransform = `translate(${currentTargetRect.left}px, ${currentTargetRect.top}px) scale(1, 1)`;

            // Préparer l'affichage des éléments via classes CSS uniquement
            overlay.classList.add('lb-visible');
            activeClone.classList.add('lb-open');
            el.classList.add('lb-hidden');
            document.body.classList.add('lb-no-scroll');

            // 4. Play : lancer l'animation GPU via Web Animations API (compatible CSP)
            const animation = activeClone.animate(
                [
                    {
                        width: `${currentTargetRect.width}px`,
                        height: `${currentTargetRect.height}px`,
                        transform: startTransform,
                        boxShadow: '0 20px 50px rgba(0, 0, 0, 0)'
                    },
                    {
                        width: `${currentTargetRect.width}px`,
                        height: `${currentTargetRect.height}px`,
                        transform: endTransform,
                        boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)'
                    }
                ],
                {
                    duration: animationDuration,
                    easing: easing,
                    fill: 'forwards'
                }
            );

            animation.onfinish = () => {
                isAnimating = false;
            };
        };

        /**
         * Ferme la Lightbox en ramenant l'image à sa position d'origine
         */
        const closeLightbox = () => {
            if (isAnimating || !overlay || !activeClone || !originalElement || !currentImageMeta || !currentTargetRect) return;
            isAnimating = true;

            // 1. Recalculer la géométrie actuelle de l'élément d'origine
            const destRect = getRenderedImageRect(originalElement, currentImageMeta);

            // 2. Calculer les transformations de départ (centre) et d'arrivée (miniature)
            const startTransform = `translate(${currentTargetRect.left}px, ${currentTargetRect.top}px) scale(1, 1)`;
            const endTransform = getTransformForRect(destRect, currentTargetRect);

            // Masquer l'overlay et le bouton X
            overlay.classList.remove('lb-visible');

            // 3. Animer le retour vers la miniature via Web Animations API
            const animation = activeClone.animate(
                [
                    {
                        width: `${currentTargetRect.width}px`,
                        height: `${currentTargetRect.height}px`,
                        transform: startTransform,
                        boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)'
                    },
                    {
                        width: `${currentTargetRect.width}px`,
                        height: `${currentTargetRect.height}px`,
                        transform: endTransform,
                        boxShadow: '0 20px 50px rgba(0, 0, 0, 0)'
                    }
                ],
                {
                    duration: animationDuration,
                    easing: easing,
                    fill: 'forwards'
                }
            );

            // 4. Nettoyage une fois l'animation de fermeture terminée
            animation.onfinish = () => {
                if (originalElement) {
                    originalElement.classList.remove('lb-hidden');
                }
                activeClone.classList.remove('lb-open');
                document.body.classList.remove('lb-no-scroll');

                // Annuler les animations persistantes (fill: 'forwards') pour libérer la mémoire
                activeClone.getAnimations().forEach((anim) => anim.cancel());

                originalElement = null;
                currentImageMeta = null;
                currentTargetRect = null;
                isAnimating = false;
            };
        };

        /**
         * Écouteur global par délégation d'événements
         */
        document.addEventListener('click', (e) => {
            const targetEl = e.target.closest(targetSelector);
            if (targetEl) {
                const rect = targetEl.getBoundingClientRect();
                // Ignorer les éléments trop petits (ex: icônes ou logos <= 100px)
                if (rect.width <= 100 && rect.height <= 100) return;

                e.preventDefault();
                openLightbox(targetEl);
            }
        });
    };

    // Lancement automatique dès que le DOM est prêt
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
