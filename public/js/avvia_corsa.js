"use strict";

document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('parcheggio');
    const mezziCards = document.querySelectorAll('.mezzo-card');

    function filterMezzi() {
      const selectedId = select.value;
      mezziCards.forEach(card => {
        card.style.display = (card.dataset.parcheggio.trim() === selectedId) ? 'block' : 'none';
      });
    }

    select.addEventListener('change', filterMezzi);
    filterMezzi(); // iniziale

    const form = document.querySelector('form');
    const erroreBox = document.getElementById('errore-corsa');

    form.addEventListener('submit', (e) => {
    const selected = document.querySelector('input[name="mezzoId"]:checked');
    if (!selected) {
        e.preventDefault();
        erroreBox.style.display = 'block';
    } else {
        erroreBox.style.display = 'none';
    }
    });
});