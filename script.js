document.addEventListener('DOMContentLoaded', () => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionPreferenceChange = (callback) => {
        if (motionPreference.addEventListener) {
            motionPreference.addEventListener('change', callback);
        } else {
            motionPreference.addListener(callback);
        }
    };

    /* =======================================================
       BACKGROUND CANVAS SCROLL ANIMATION
       Smooth 180-frame sequence scrubbed by page scroll position
       with LERP smoothing, preloading, high-DPI scaling, and cover-fit.
       ======================================================= */
    const bgCanvas = document.getElementById('bg-canvas');
    if (bgCanvas) {
        const ctx = bgCanvas.getContext('2d', { alpha: false });
        const TOTAL_FRAMES = 180;
        const frames = [];
        let targetFrame = 0;
        let currentFrameFloat = 0;
        let currentFrameIndex = 0;
        let isAnimating = false;
        let animationFrameId = null;
        const LERP_FACTOR = 0.12;
        let lerpFactor = motionPreference.matches ? 1 : LERP_FACTOR;

        // Path generator for 3-digit zero-padded frames
        const getFramePath = (index) => {
            const num = String(index + 1).padStart(3, '0');
            return `images/ezgif-53c3dd8dfb5a4fb6-jpg/ezgif-frame-${num}.jpg`;
        };

        // Calculate scroll fraction between 0.0 and 1.0
        function calculateScrollProgress() {
            const scrollTop = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
            const scrollHeight = document.documentElement.scrollHeight || document.body.scrollHeight || 1;
            const clientHeight = window.innerHeight || document.documentElement.clientHeight || 1;
            const maxScroll = Math.max(scrollHeight - clientHeight, 1);
            return Math.min(Math.max(scrollTop / maxScroll, 0), 1);
        }

        // Draw the frame onto the canvas using aspect-ratio 'cover'
        function drawFrame(img) {
            if (!img || !img.complete || img.naturalWidth === 0) return;
            const cWidth = bgCanvas.width;
            const cHeight = bgCanvas.height;
            const imgWidth = img.naturalWidth;
            const imgHeight = img.naturalHeight;

            const canvasRatio = cWidth / cHeight;
            const imgRatio = imgWidth / imgHeight;

            let drawWidth, drawHeight, offsetX, offsetY;

            if (canvasRatio > imgRatio) {
                drawWidth = cWidth;
                drawHeight = cWidth / imgRatio;
                offsetX = 0;
                offsetY = (cHeight - drawHeight) / 2;
            } else {
                drawHeight = cHeight;
                drawWidth = cHeight * imgRatio;
                offsetX = (cWidth - drawWidth) / 2;
                offsetY = 0;
            }

            ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
        }

        // Draw current or nearest available loaded frame
        function drawCurrentFrame() {
            let imgToDraw = frames[currentFrameIndex];
            if (!imgToDraw || !imgToDraw.complete || imgToDraw.naturalWidth === 0) {
                // Search backward for the closest loaded frame
                for (let i = currentFrameIndex; i >= 0; i--) {
                    if (frames[i] && frames[i].complete && frames[i].naturalWidth > 0) {
                        imgToDraw = frames[i];
                        break;
                    }
                }
                // Search forward if backward didn't find one
                if (!imgToDraw || !imgToDraw.complete) {
                    for (let i = currentFrameIndex; i < TOTAL_FRAMES; i++) {
                        if (frames[i] && frames[i].complete && frames[i].naturalWidth > 0) {
                            imgToDraw = frames[i];
                            break;
                        }
                    }
                }
            }
            if (imgToDraw) {
                drawFrame(imgToDraw);
            }
        }

        // Resize canvas matching device pixel ratio
        function resizeCanvas() {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            bgCanvas.width = Math.round(window.innerWidth * dpr);
            bgCanvas.height = Math.round(window.innerHeight * dpr);
            updateScrollTarget();
            drawCurrentFrame();
        }

        function updateScrollTarget() {
            const progress = calculateScrollProgress();
            targetFrame = progress * (TOTAL_FRAMES - 1);
            startRenderLoop();
        }

        function renderLoop() {
            // Smoothly interpolate current frame toward target frame
            const diff = targetFrame - currentFrameFloat;
            if (Math.abs(diff) < 0.005) {
                currentFrameFloat = targetFrame;
                isAnimating = false;
            } else {
            currentFrameFloat += diff * lerpFactor;
            }

            const newFrameIndex = Math.min(Math.max(Math.round(currentFrameFloat), 0), TOTAL_FRAMES - 1);
            if (newFrameIndex !== currentFrameIndex || !isAnimating) {
                currentFrameIndex = newFrameIndex;
                drawCurrentFrame();
            }

            if (isAnimating) {
                animationFrameId = requestAnimationFrame(renderLoop);
            }
        }

        function startRenderLoop() {
            if (!isAnimating) {
                isAnimating = true;
                if (animationFrameId) cancelAnimationFrame(animationFrameId);
                animationFrameId = requestAnimationFrame(renderLoop);
            }
        }

        window.addEventListener('scroll', updateScrollTarget, { passive: true });
        window.addEventListener('resize', resizeCanvas, { passive: true });

        // Preload all 180 frames
        for (let i = 0; i < TOTAL_FRAMES; i++) {
            const img = new Image();
            img.src = getFramePath(i);
            img.onload = () => {
                // Draw immediate frame on initial load
                if (i === 0 && currentFrameIndex === 0) {
                    drawFrame(img);
                }
                // If this is the current target frame, render it
                if (i === currentFrameIndex) {
                    drawCurrentFrame();
                }
            };
            frames.push(img);
        }

        // Initial setup
        resizeCanvas();
        updateScrollTarget();

        // Handle visibility
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) {
                updateScrollTarget();
            }
        });

        onMotionPreferenceChange((event) => {
            lerpFactor = event.matches ? 1 : LERP_FACTOR;
            updateScrollTarget();
        });
    }


    /* =======================================================
       LIVE CLOCK
       Updates the date/time text in the hero footer every second.
       ======================================================= */
    const dateEl = document.getElementById("date");
    const timeEl = document.getElementById("time");

    function refreshClock() {
        if (!dateEl || !timeEl) return;
        const now = new Date();

        const dateConfig = { month: 'short', day: '2-digit', year: 'numeric' };
        const timeConfig = { hour: '2-digit', minute: '2-digit', hour12: true };

        dateEl.textContent = now.toLocaleDateString('en-US', dateConfig).toUpperCase();
        timeEl.textContent = now.toLocaleTimeString('en-US', timeConfig);
    }

    refreshClock();
    setInterval(refreshClock, 1000);


    /* =======================================================
       SCROLL REVEAL ANIMATIONS
       Adds the "active" class to any .reveal-on-scroll element
       while it's in the viewport.
       ======================================================= */
    const revealItems = document.querySelectorAll('.reveal-on-scroll');

    if ('IntersectionObserver' in window) {
        const revealObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('active');
                    observer.unobserve(entry.target);
                }
            });
        }, {
            threshold: 0.05,
            rootMargin: "0px 0px -10px 0px"
        });

        revealItems.forEach(item => revealObserver.observe(item));
    } else {
        revealItems.forEach(item => {
            item.classList.add('active');
        });
    }


    /* =======================================================
       SKILLS SLIDER
       Bounded, responsive carousel that always moves between
       complete language cards.
       ======================================================= */
    const skillsSlider = document.getElementById("skillsSlider");
    const skillsPrev = document.getElementById("skillsPrev");
    const skillsNext = document.getElementById("skillsNext");
    if (skillsSlider && skillsPrev && skillsNext && skillsSlider.querySelector(".media-card")) {
        const skillsTrack = skillsSlider.querySelector(".media-slider");
        const skillsCards = Array.from(skillsTrack.querySelectorAll(".media-card"));
        const reducedMotion = motionPreference;
        let currentIndex = 0;
        let maxIndex = 0;
        let visibleCount = 1;
        let cardWidth = 0;
        let itemStep = 0;
        let resizeFrame;
        let pointerStart = null;

        function getTrackGap() {
            const styles = window.getComputedStyle(skillsTrack);
            return parseFloat(styles.columnGap || styles.gap) || 0;
        }

        function updateControls() {
            skillsPrev.disabled = currentIndex === 0;
            skillsNext.disabled = currentIndex === maxIndex;
            skillsPrev.setAttribute("aria-disabled", String(skillsPrev.disabled));
            skillsNext.setAttribute("aria-disabled", String(skillsNext.disabled));
        }

        function renderPosition(animate = !reducedMotion.matches) {
            skillsTrack.style.transition = animate ? "" : "none";
            skillsTrack.style.transform = `translate3d(${-currentIndex * itemStep}px, 0, 0)`;

            if (!animate) {
                requestAnimationFrame(() => {
                    skillsTrack.style.transition = "";
                });
            }

            updateControls();
        }

        function recalculateLayout() {
            const viewportWidth = skillsSlider.clientWidth;
            const gap = getTrackGap();
            const minimumCardWidth = 220;

            if (!viewportWidth) return;

            visibleCount = Math.max(
                1,
                Math.min(skillsCards.length, Math.floor((viewportWidth + gap) / (minimumCardWidth + gap)))
            );
            cardWidth = (viewportWidth - gap * (visibleCount - 1)) / visibleCount;
            itemStep = cardWidth + gap;
            maxIndex = Math.max(0, skillsCards.length - visibleCount);
            currentIndex = Math.min(currentIndex, maxIndex);

            skillsTrack.style.setProperty("--skills-card-width", `${cardWidth}px`);
            renderPosition(false);
        }

        function moveTo(index) {
            const nextIndex = Math.max(0, Math.min(index, maxIndex));
            if (nextIndex === currentIndex) return;
            currentIndex = nextIndex;
            renderPosition();
        }

        skillsNext.addEventListener("click", () => moveTo(currentIndex + 1));
        skillsPrev.addEventListener("click", () => moveTo(currentIndex - 1));

        skillsSlider.addEventListener("pointerdown", (event) => {
            if (event.pointerType === "mouse" && event.button !== 0) return;
            pointerStart = { x: event.clientX, y: event.clientY };
        });

        skillsSlider.addEventListener("pointerup", (event) => {
            if (!pointerStart) return;
            const deltaX = event.clientX - pointerStart.x;
            const deltaY = event.clientY - pointerStart.y;
            pointerStart = null;

            if (Math.abs(deltaX) > 40 && Math.abs(deltaX) > Math.abs(deltaY)) {
                moveTo(currentIndex + (deltaX < 0 ? 1 : -1));
            }
        });

        skillsSlider.addEventListener("pointercancel", () => {
            pointerStart = null;
        });

        const scheduleRecalculation = () => {
            cancelAnimationFrame(resizeFrame);
            resizeFrame = requestAnimationFrame(recalculateLayout);
        };

        if ("ResizeObserver" in window) {
            new ResizeObserver(scheduleRecalculation).observe(skillsSlider);
        } else {
            window.addEventListener("resize", scheduleRecalculation, { passive: true });
        }

        onMotionPreferenceChange(() => renderPosition(false));
        recalculateLayout();
    }
});
