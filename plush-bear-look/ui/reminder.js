'use strict';

// The small "Remind me" form.

const form = document.getElementById('form');
const clock = document.getElementById('clock');

// Choosing a time also picks the "At a time" option.
clock.addEventListener('input', () => { form.elements.when.value = 'clock'; });

form.addEventListener('submit', e => {
  e.preventDefault();
  const when = form.elements.when.value;
  const at = new Date();
  if (when === 'clock') {
    if (!clock.value) return clock.focus();
    const [hours, minutes] = clock.value.split(':');
    at.setHours(hours, minutes, 0, 0);
    if (at <= new Date()) at.setDate(at.getDate() + 1);   // that time has passed today, so tomorrow
  } else {
    at.setMinutes(at.getMinutes() + Number(when));
  }
  teddy.send('reminder', { text: form.elements.what.value.trim(), at: at.getTime() });
});

document.getElementById('cancel').addEventListener('click', () => close());
addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
