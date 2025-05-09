document.addEventListener('DOMContentLoaded', function() {
  const form = document.getElementById('formModificaProfilo');
  const password = document.getElementById('password');
  const confirmPassword = document.getElementById('confirmPassword');
  
  form.addEventListener('submit', function(e) {
    if(password.value && password.value.length < 8) {
      e.preventDefault();
      alert('La password deve contenere almeno 8 caratteri');
      return false;
    }
    
    if(password.value !== confirmPassword.value) {
      e.preventDefault();
      alert('Le password non coincidono');
      return false;
    }
  });
  
  // Mostra feedback dopo il salvataggio
  const urlParams = new URLSearchParams(window.location.search);
  if(urlParams.has('success')) {
    alert('Profilo aggiornato con successo!');
  }
});
