document.addEventListener('DOMContentLoaded', function () {
    // Recupera i dati dei parcheggi e mezzi dal backend
    const parcheggi = window.PARCHEGGI_DATA || [];

    const parcheggioPartenza = document.getElementById('parcheggio_partenza');
    const mezzoSelect = document.getElementById('mezzo_id');

    if (parcheggioPartenza && mezzoSelect) {
        parcheggioPartenza.addEventListener('change', function () {
            const selectedId = this.value;
            mezzoSelect.innerHTML = '';
            mezzoSelect.disabled = true;

            if (!selectedId) {
                mezzoSelect.innerHTML = '<option value="">Seleziona un parcheggio</option>';
                return;
            }

            const parcheggio = parcheggi.find(p => p.id === Number(selectedId));
            if (parcheggio && parcheggio.mezzi && parcheggio.mezzi.length > 0) {
                mezzoSelect.disabled = false;
                mezzoSelect.innerHTML = '<option value="">Seleziona...</option>';
                parcheggio.mezzi.forEach(mezzo => {
                    mezzoSelect.innerHTML += `<option value="${mezzo.id}">${mezzo.tipo}</option>`;
                });
            } else {
                mezzoSelect.innerHTML = '<option value="">Nessun mezzo disponibile</option>';
            }
        });
    }
});