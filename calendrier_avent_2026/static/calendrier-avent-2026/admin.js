window.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("change-date-form");
    const dateInput = document.getElementById("new_date");
    const okBtn = form.querySelector('input[value="OK"]');
    const deleteBtn = form.querySelector('input[value="Supprimer"]');

    // 1. Cacher le bouton OK dans tous les cas
    if (okBtn) {
        okBtn.parentElement.style.display = "none";
    }

    // 2. Gérer la visibilité du bouton Supprimer
    // (Caché s'il y a une date, affiché s'il n'y en a pas)
    const toggleDeleteButton = () => {
        if (!deleteBtn) return;
        const hasDate = dateInput.value.trim() !== "";
        deleteBtn.parentElement.style.display = hasDate ? "block" : "none";
    };

    // Vérification initiale au chargement de la page
    toggleDeleteButton();

    // 3. Bloquer l'envoi classique du formulaire (ex: touche Entrée)
    form.addEventListener("submit", (e) => {
        e.preventDefault();
    });

    // 4. Mettre à jour le DOM (classes et attributs des balises <a>)
    const updateScenesUI = (selectedDateStr) => {
        const scenes = document.querySelectorAll(".scene");

        // Calcul du jour actuel par rapport à la date sélectionnée
        // (Logique standard calendrier de l'Avent : 1 à 25 décembre)
        let today = -1;

        const date = selectedDateStr ? new Date(selectedDateStr + "T00:00:00") : new Date();
        if (date.getMonth() == 11 && date.getDate() <= 25)
            today = date.getDate();

        scenes.forEach((scene) => {
            const day = parseInt(new URL(scene.href).pathname.replace(/\/$/, "").split("/").at(-1), 10);
            if (isNaN(day)) return;

            // Gestion de data-locked="true"
            if (today > -1 && day < today) {
                scene.setAttribute("data-locked", "true");
            } else {
                scene.removeAttribute("data-locked");
            }

            // Gestion des classes is-today / no-jump
            scene.classList.toggle("is-today", day === today);
            if (day === today) {
                scene.classList.remove("no-jump");
            } else {
                const jumpEl = scene.querySelector('.gift-jump');
                const anim = jumpEl && jumpEl.getAnimations()[0];
                if (anim && anim.currentTime % 2000 >= 1160) {
                    jumpEl.addEventListener("animationiteration", () => {
                        document.body.classList.add('no-jump-anim');
                    }, { once: true });
                } else {
                    scene.classList.add("no-jump");
                }
            }
        });
    };

    // 5. Fonction d'envoi asynchrone (fetch)
    const spinner = document.getElementById("loading-spinner");
    const errorContainer = document.getElementById("error-container");

    const sendFormData = async (isDelete = false) => {
        const formData = new FormData(form);

        if (isDelete) {
            formData.set("delete", "Supprimer");
            formData.delete("new_date");
        }

        // Afficher le spinner et désactiver les champs pendant l'envoi
        if (spinner) spinner.style.display = "";
        if (errorContainer) errorContainer.style.display = "none";
        dateInput.disabled = true;

        try {
            const response = await fetch(form.action || window.location.href, {
                method: "POST",
                body: formData,
                headers: { Accept: "application/json" },
            });
            const data = await response.json();

            if (response.ok && data.ok) {
                toggleDeleteButton();
                updateScenesUI(isDelete ? "" : dateInput.value);
            } else {
                throw new Error("Erreur serveur lors de la mise à jour : " + response.status);
                error.style.display = "";
            }
        } catch (error) {
            console.error(error);
            errorContainer.textContent = "⚠️ " + error;
            errorContainer.style.display = "";
        } finally {
            // Cacher le spinner et réactiver le champ une fois terminé
            if (spinner) spinner.style.display = "none";
            dateInput.disabled = false;
        }
    };

    // Écouteur sur le changement de date
    dateInput.addEventListener("change", () => {
        toggleDeleteButton();
        sendFormData(false);
    });

    // Écouteur sur le clic du bouton Supprimer
    if (deleteBtn) {
        deleteBtn.addEventListener("click", (e) => {
            e.preventDefault();
            dateInput.value = "";
            toggleDeleteButton();
            sendFormData(true);
        });
    }
});
