const toneEl = document.getElementById('tone');
const lengthEl = document.getElementById('length');
const languageEl = document.getElementById('language');
const senderNameEl = document.getElementById('senderName');
const styleNotesEl = document.getElementById('styleNotes');
const styleNotesCountEl = document.getElementById('styleNotesCount');
const saveBtn = document.getElementById('saveBtn');

function updateStyleNotesCount() {
    styleNotesCountEl.textContent = `${styleNotesEl.value.length}/${MailWiseLib.MAX_STYLE_NOTES_LENGTH}`;
}
const statusEl = document.getElementById('status');

let statusTimer = null;

function populateSelect(selectEl, options) {
    for (const opt of options) {
        const optionEl = document.createElement('option');
        optionEl.value = opt.value;
        optionEl.textContent = opt.label;
        selectEl.appendChild(optionEl);
    }
}

populateSelect(toneEl, MailWiseLib.TONES);
populateSelect(lengthEl, MailWiseLib.LENGTHS);
populateSelect(languageEl, MailWiseLib.LANGUAGES);

chrome.storage.sync.get(MailWiseLib.DEFAULT_SETTINGS, (stored) => {
    const settings = MailWiseLib.mergeSettings(stored);
    toneEl.value = settings.tone;
    lengthEl.value = settings.length;
    languageEl.value = settings.language;
    senderNameEl.value = settings.senderName;
    styleNotesEl.value = settings.styleNotes;
    updateStyleNotesCount();
});

styleNotesEl.addEventListener('input', updateStyleNotesCount);

saveBtn.addEventListener('click', () => {
    const nextSettings = MailWiseLib.mergeSettings({
        tone: toneEl.value,
        length: lengthEl.value,
        language: languageEl.value,
        senderName: senderNameEl.value,
        styleNotes: styleNotesEl.value,
    });
    chrome.storage.sync.set(nextSettings, () => {
        statusEl.textContent = 'Saved';
        if (statusTimer) clearTimeout(statusTimer);
        statusTimer = setTimeout(() => {
            statusEl.textContent = '';
        }, 2000);
    });
});
