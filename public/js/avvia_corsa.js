"use strict";

document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('parcheggio');
    const mezziCards = document.querySelectorAll('.mezzo-card');
    const noMezziText = document.getElementById('no-mezzi');

    function filterMezzi() {
      const selectedId = select.value;
      let shown = 0;
      mezziCards.forEach(card => {
        if(card.dataset.parcheggio === selectedId) {
          card.style.display = 'block';
          shown++;
        }
        else {
          card.style.display = 'none';
        }
        noMezziText.style.display = shown === 0 ? 'block' : 'none';
      });
    }

    select.addEventListener('change', filterMezzi);
    filterMezzi(); // iniziale

    const form = document.querySelector('form');
    const erroreBox = document.getElementById('errore-corsa');
    
    form.addEventListener('submit', (e) => {
      submitBtn.disabled = true; // per evitare doppio invio
    });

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