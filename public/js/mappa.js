/**
 * Script Gestione Mappa (Leaflet.js)
 * 
 * Questo script inizializza e gestisce la mappa interattiva utilizzando la libreria Leaflet.
 * Visualizza la posizione dei parcheggi disponibili sulla mappa di Vercelli.
 */

document.addEventListener('DOMContentLoaded', function initMap() {
    // Coordinate geografiche di Vercelli (centro mappa)
    const vercelliLocation = [45.325000, 8.42500]; // Latitudine, Longitudine

    // Inizializzazione dell'oggetto mappa Leaflet
    // 'map-container' è l'ID del div HTML che conterrà la mappa
    // 14 è il livello di zoom iniziale
    const map = L.map('map-container').setView(vercelliLocation, 14);

    // Aggiunta del layer grafico (tiles) da OpenStreetMap
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    // Recupero dei dati dei parcheggi dal DOM
    // I dati sono inseriti dal server in un attributo 'data-parcheggi' di un elemento nascosto
    const parcheggiElement = document.getElementById('parcheggi-data');
    const parcheggi = JSON.parse(parcheggiElement.getAttribute('data-parcheggi')); 

    // Iterazione su ogni parcheggio per aggiungere i marker sulla mappa
    parcheggi.forEach(parcheggio => {
        // Crea un marker alle coordinate del parcheggio
        const marker = L.marker([parcheggio.latitudine, parcheggio.longitudine]).addTo(map);
        
        // Aggiunge un popup informativo che appare al click sul marker
        marker.bindPopup(`
            <b>${parcheggio.nome}</b><br>
            ${parcheggio.via}<br>
            Mezzi disponibili: ${parcheggio.mezziDisponibili}
        `);
    });
});
