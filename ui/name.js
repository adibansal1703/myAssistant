'use strict';

// The little window where he asks your name. main.js saves the answer and closes the window.

const what = document.getElementById('what');
what.value = new URLSearchParams(location.search).get('name') ?? '';
what.select();

document.getElementById('form').addEventListener('submit', e => {
  e.preventDefault();
  teddy.send('name', what.value);
});

const never = () => teddy.send('name', null);      // closed without an answer
document.getElementById('close').addEventListener('click', never);
addEventListener('keydown', e => { if (e.key === 'Escape') never(); });
