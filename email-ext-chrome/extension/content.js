const BASE_API_URL = 'https://demo-deployment-latest-9em1.onrender.com/api/email';
const HEALTH_URL = `${new URL(BASE_API_URL).origin}/health`;
const STREAM_URL = `${BASE_API_URL}/generate/stream`;
const REFINE_URL = `${BASE_API_URL}/refine`;
const SUMMARIZE_URL = `${BASE_API_URL}/summarize`;

const healthPinger = MailWiseLib.createHealthPinger(HEALTH_URL, (...args) => fetch(...args));

let currentSettings = { ...MailWiseLib.DEFAULT_SETTINGS };
const activeInstances = new Set();
let selectorHealthReported = false;
let selectorHealthTimer = null;

function loadSettings() {
    if (!chrome?.storage?.sync) return;
    chrome.storage.sync.get(MailWiseLib.DEFAULT_SETTINGS, (stored) => {
        currentSettings = MailWiseLib.mergeSettings(stored);
        activeInstances.forEach((applySettings) => applySettings(currentSettings));
    });
}

if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'sync') return;
        const next = { ...currentSettings };
        for (const [key, change] of Object.entries(changes)) {
            next[key] = change.newValue;
        }
        currentSettings = MailWiseLib.mergeSettings(next);
        activeInstances.forEach((applySettings) => applySettings(currentSettings));
    });
}

loadSettings();

function createField(labelText, options, initialValue) {
    const wrapper = document.createElement('div');
    wrapper.className = 'mw-field';

    const label = document.createElement('label');
    label.className = 'mw-label';
    label.textContent = labelText;

    const select = document.createElement('select');
    select.className = 'mw-select';
    for (const opt of options) {
        const optionEl = document.createElement('option');
        optionEl.value = opt.value;
        optionEl.textContent = opt.label;
        select.appendChild(optionEl);
    }
    select.value = initialValue;

    label.appendChild(select);
    wrapper.appendChild(label);
    return { wrapper, select };
}

function applyDarkTheme(targetEl, composeRoot) {
    if (MailWiseLib.isDarkBackground(composeRoot, window)) {
        targetEl.classList.add('mw-dark');
    } else {
        targetEl.classList.remove('mw-dark');
    }
}

function showInlineNotice(toolbar, composeRoot, message, { variant = 'error', autoRemoveMs = 5000 } = {}) {
    const container = toolbar.parentElement;
    if (!container) return null;
    container.querySelectorAll('.mw-notice').forEach((el) => el.remove());

    const notice = document.createElement('div');
    notice.className = variant === 'neutral' ? 'mw-notice mw-notice-neutral' : 'mw-notice';
    applyDarkTheme(notice, composeRoot);
    notice.textContent = message;
    container.appendChild(notice);
    if (autoRemoveMs > 0) {
        setTimeout(() => {
            if (notice.isConnected) notice.remove();
        }, autoRemoveMs);
    }
    return notice;
}

function clearNotices(toolbar) {
    toolbar.parentElement?.querySelectorAll('.mw-notice').forEach((el) => el.remove());
}

function showSummaryCard(toolbar, composeRoot, summaryData) {
    const container = toolbar.parentElement;
    if (!container) return;
    const existing = container.querySelector('.mw-summary-card');
    if (existing) existing.remove();

    const card = document.createElement('div');
    card.className = 'mw-summary-card';
    applyDarkTheme(card, composeRoot);

    const header = document.createElement('div');
    header.className = 'mw-summary-header';
    const title = document.createElement('span');
    title.textContent = 'Thread summary';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'mw-close-btn';
    closeBtn.setAttribute('aria-label', 'Dismiss summary');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => card.remove());
    header.appendChild(title);
    header.appendChild(closeBtn);
    card.appendChild(header);

    const summaryText = document.createElement('div');
    summaryText.textContent = summaryData.summary;
    card.appendChild(summaryText);

    if (Array.isArray(summaryData.actionItems) && summaryData.actionItems.length > 0) {
        const list = document.createElement('ul');
        list.className = 'mw-summary-list';
        for (const item of summaryData.actionItems) {
            const li = document.createElement('li');
            li.textContent = item;
            list.appendChild(li);
        }
        card.appendChild(list);
    }

    container.insertBefore(card, toolbar);
}

async function parseErrorResponse(response) {
    let errBody = null;
    const requestId = response.headers.get('X-Request-Id');
    try {
        errBody = await response.json();
    } catch {
        // Non-JSON error body; keep status fallback
    }
    return MailWiseLib.parseErrorPayload(response.status, errBody, requestId);
}

function setMainButtonState(mainBtn, isLoading, labelText) {
    mainBtn.disabled = isLoading;
    mainBtn.textContent = '';
    if (isLoading) {
        const spinner = document.createElement('span');
        spinner.className = 'mw-spinner';
        spinner.setAttribute('aria-hidden', 'true');
        mainBtn.appendChild(spinner);
    }
    mainBtn.appendChild(document.createTextNode(labelText));
}

function injectControls(toolbar) {
    const composeRoot = MailWiseLib.findComposeRoot(toolbar, document);
    if (!composeRoot || toolbar.querySelector('.mw-controls')) {
        return;
    }
    healthPinger.ping();

    const controls = document.createElement('div');
    controls.className = 'mw-controls';
    applyDarkTheme(controls, composeRoot);

    const splitBtn = document.createElement('div');
    splitBtn.className = 'mw-split-btn';

    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'mw-main-btn';
    setMainButtonState(mainBtn, false, 'AI reply');

    const arrowBtn = document.createElement('button');
    arrowBtn.type = 'button';
    arrowBtn.className = 'mw-arrow-btn';
    arrowBtn.setAttribute('aria-label', 'Reply options');
    arrowBtn.setAttribute('aria-expanded', 'false');
    arrowBtn.textContent = '▾';

    splitBtn.appendChild(mainBtn);
    splitBtn.appendChild(arrowBtn);

    const popover = document.createElement('div');
    popover.className = 'mw-popover';
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', 'Reply options');
    popover.hidden = true;

    const toneField = createField('Tone', MailWiseLib.TONES, currentSettings.tone);
    const lengthField = createField('Length', MailWiseLib.LENGTHS, currentSettings.length);
    const languageField = createField('Language', MailWiseLib.LANGUAGES, currentSettings.language);
    const goalField = createField('Goal', MailWiseLib.GOALS, currentSettings.goal);

    popover.appendChild(toneField.wrapper);
    popover.appendChild(lengthField.wrapper);
    popover.appendChild(languageField.wrapper);
    popover.appendChild(goalField.wrapper);

    const actionsRow = document.createElement('div');
    actionsRow.className = 'mw-actions';

    const summarizeBtn = document.createElement('button');
    summarizeBtn.type = 'button';
    summarizeBtn.className = 'mw-popover-btn';
    summarizeBtn.textContent = 'Summarize thread';

    const shortenBtn = document.createElement('button');
    shortenBtn.type = 'button';
    shortenBtn.className = 'mw-popover-btn';
    shortenBtn.textContent = 'Shorten';

    const formalBtn = document.createElement('button');
    formalBtn.type = 'button';
    formalBtn.className = 'mw-popover-btn';
    formalBtn.textContent = 'More formal';

    actionsRow.appendChild(summarizeBtn);
    actionsRow.appendChild(shortenBtn);
    actionsRow.appendChild(formalBtn);
    popover.appendChild(actionsRow);

    controls.appendChild(splitBtn);
    controls.appendChild(popover);

    const applySettings = (settings) => {
        toneField.select.value = settings.tone;
        lengthField.select.value = settings.length;
        languageField.select.value = settings.language;
        goalField.select.value = settings.goal;
    };
    activeInstances.add(applySettings);

    let isBusy = false;

    const closePopover = (restoreFocus) => {
        if (popover.hidden) return;
        popover.hidden = true;
        arrowBtn.setAttribute('aria-expanded', 'false');
        if (restoreFocus) arrowBtn.focus();
    };

    const openPopover = () => {
        applyDarkTheme(controls, composeRoot);
        const composeBox = composeRoot.querySelector(MailWiseLib.GMAIL_SELECTORS.composeBody);
        const hasAiReply = Boolean(composeBox?.querySelector('[data-ai-reply="true"]'));
        const context = MailWiseLib.buildRequestContext(composeRoot, document);
        const isThreadOpen = Boolean(context && context.mode === 'reply');

        summarizeBtn.hidden = !isThreadOpen;
        shortenBtn.hidden = !hasAiReply;
        formalBtn.hidden = !hasAiReply;
        actionsRow.hidden = !isThreadOpen && !hasAiReply;

        popover.hidden = false;
        arrowBtn.setAttribute('aria-expanded', 'true');
        toneField.select.focus();
    };

    arrowBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (popover.hidden) {
            openPopover();
        } else {
            closePopover(true);
        }
    });

    document.addEventListener('click', (e) => {
        if (!controls.contains(e.target)) {
            closePopover(false);
        }
    });

    controls.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !popover.hidden) {
            e.stopPropagation();
            closePopover(true);
        }
    });

    const handleGenerate = async () => {
        if (isBusy) return;
        closePopover(false);
        applyDarkTheme(controls, composeRoot);

        const context = MailWiseLib.buildRequestContext(composeRoot, document);
        if (!context) {
            showInlineNotice(toolbar, composeRoot, 'Add a subject or a few notes first.');
            return;
        }
        const composeBox = composeRoot.querySelector(MailWiseLib.GMAIL_SELECTORS.composeBody);
        if (!composeBox) {
            showInlineNotice(toolbar, composeRoot, 'Could not find Gmail compose box.');
            return;
        }

        isBusy = true;
        arrowBtn.disabled = true;
        setMainButtonState(mainBtn, true, 'Generating...');
        clearNotices(toolbar);

        let slowNotice = null;
        let slowTimer = setTimeout(() => {
            slowTimer = null;
            if (composeRoot.isConnected) {
                slowNotice = showInlineNotice(
                    toolbar,
                    composeRoot,
                    'Waking up the server. This can take up to a minute.',
                    { variant: 'neutral', autoRemoveMs: 0 },
                );
            }
        }, 5000);

        const clearSlowNotice = () => {
            if (slowTimer !== null) {
                clearTimeout(slowTimer);
                slowTimer = null;
            }
            if (slowNotice) {
                slowNotice.remove();
                slowNotice = null;
            }
        };

        let accumulated = '';
        try {
            const response = await fetch(STREAM_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(MailWiseLib.buildGenerateBody(context, {
                    tone: toneField.select.value,
                    length: lengthField.select.value,
                    language: languageField.select.value,
                    goal: goalField.select.value,
                    senderName: currentSettings.senderName,
                    styleNotes: currentSettings.styleNotes,
                })),
            });

            if (!response.ok) {
                clearSlowNotice();
                const errInfo = await parseErrorResponse(response);
                if (errInfo.outOfScope) {
                    showInlineNotice(toolbar, composeRoot, errInfo.message, { variant: 'neutral' });
                    return;
                }
                throw new Error(errInfo.message);
            }
            if (!response.body) {
                throw new Error('Streaming is not supported by this browser.');
            }

            const streamRequestId = response.headers.get('X-Request-Id');
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            const parser = MailWiseLib.createSseParser();

            while (true) {
                const { value, done } = await reader.read();
                if (done) break;

                const events = parser.feed(decoder.decode(value, { stream: true }));
                for (const evt of events) {
                    if (evt.type === 'done') {
                        clearSlowNotice();
                        MailWiseLib.insertGeneratedReply(composeBox, accumulated, document, { dispatchInput: true });
                        setMainButtonState(mainBtn, false, 'Regenerate');
                        const placeholders = MailWiseLib.findPlaceholders(accumulated);
                        if (placeholders.length > 0) {
                            showInlineNotice(
                                toolbar,
                                composeRoot,
                                MailWiseLib.formatPlaceholderNotice(placeholders),
                                { variant: 'neutral', autoRemoveMs: 0 },
                            );
                        }
                        return;
                    }
                    if (evt.type === 'error') {
                        clearSlowNotice();
                        throw new Error(MailWiseLib.formatErrorWithRef(evt.error, streamRequestId));
                    }
                    if (evt.type === 'out_of_scope') {
                        clearSlowNotice();
                        showInlineNotice(toolbar, composeRoot, evt.message, { variant: 'neutral' });
                        return;
                    }
                    if (evt.type === 'text') {
                        clearSlowNotice();
                        accumulated += evt.text;
                        MailWiseLib.insertGeneratedReply(composeBox, accumulated, document, { dispatchInput: false });
                    }
                }
            }

            if (!parser.isCompletedCleanly()) {
                clearSlowNotice();
                if (accumulated) {
                    MailWiseLib.insertGeneratedReply(composeBox, accumulated, document, { dispatchInput: true });
                }
                throw new Error(
                    MailWiseLib.formatErrorWithRef('Connection interrupted — the reply may be incomplete.', streamRequestId),
                );
            }
        } catch (err) {
            clearSlowNotice();
            showInlineNotice(toolbar, composeRoot, err.message || 'The AI service returned an error. Please try again.');
            setMainButtonState(mainBtn, false, accumulated ? 'Regenerate' : 'AI reply');
        } finally {
            clearSlowNotice();
            isBusy = false;
            arrowBtn.disabled = false;
            if (mainBtn.disabled) {
                setMainButtonState(mainBtn, false, accumulated ? 'Regenerate' : 'AI reply');
            }
        }
    };

    const handleRefine = async (action) => {
        if (isBusy) return;
        const composeBox = composeRoot.querySelector(MailWiseLib.GMAIL_SELECTORS.composeBody);
        const aiBlock = composeBox?.querySelector('[data-ai-reply="true"]');
        if (!composeBox || !aiBlock || !aiBlock.textContent.trim()) return;

        closePopover(false);
        isBusy = true;
        arrowBtn.disabled = true;
        setMainButtonState(mainBtn, true, 'Refining...');
        clearNotices(toolbar);

        let slowNotice = null;
        let slowTimer = setTimeout(() => {
            slowTimer = null;
            if (composeRoot.isConnected) {
                slowNotice = showInlineNotice(
                    toolbar,
                    composeRoot,
                    'Waking up the server. This can take up to a minute.',
                    { variant: 'neutral', autoRemoveMs: 0 },
                );
            }
        }, 5000);

        const clearSlowNotice = () => {
            if (slowTimer !== null) {
                clearTimeout(slowTimer);
                slowTimer = null;
            }
            if (slowNotice) {
                slowNotice.remove();
                slowNotice = null;
            }
        };

        try {
            const context = MailWiseLib.buildRequestContext(composeRoot, document);
            const response = await fetch(REFINE_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(MailWiseLib.buildRefineBody({
                    originalEmail: context?.mode === 'reply' ? context.emailContent : undefined,
                    currentReply: aiBlock.textContent,
                    action,
                    language: languageField.select.value,
                    senderName: currentSettings.senderName,
                    styleNotes: currentSettings.styleNotes,
                })),
            });
            clearSlowNotice();
            if (!response.ok) {
                const errInfo = await parseErrorResponse(response);
                if (errInfo.outOfScope) {
                    showInlineNotice(toolbar, composeRoot, errInfo.message, { variant: 'neutral' });
                    return;
                }
                throw new Error(errInfo.message);
            }
            const refinedText = await response.text();
            MailWiseLib.insertGeneratedReply(composeBox, refinedText, document, { dispatchInput: true });
            const placeholders = MailWiseLib.findPlaceholders(refinedText);
            if (placeholders.length > 0) {
                showInlineNotice(
                    toolbar,
                    composeRoot,
                    MailWiseLib.formatPlaceholderNotice(placeholders),
                    { variant: 'neutral', autoRemoveMs: 0 },
                );
            }
        } catch (err) {
            clearSlowNotice();
            showInlineNotice(toolbar, composeRoot, err.message || 'The AI service returned an error. Please try again.');
        } finally {
            clearSlowNotice();
            isBusy = false;
            arrowBtn.disabled = false;
            setMainButtonState(mainBtn, false, 'Regenerate');
        }
    };

    const handleSummarize = async () => {
        if (isBusy) return;
        const context = MailWiseLib.buildRequestContext(composeRoot, document);
        if (!context || context.mode !== 'reply') return;

        closePopover(false);
        isBusy = true;
        arrowBtn.disabled = true;
        setMainButtonState(mainBtn, true, 'Summarizing...');

        try {
            const response = await fetch(SUMMARIZE_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ emailContent: context.emailContent }),
            });
            if (!response.ok) {
                const errInfo = await parseErrorResponse(response);
                throw new Error(errInfo.message);
            }
            const summaryData = await response.json();
            showSummaryCard(toolbar, composeRoot, summaryData);
        } catch (err) {
            showInlineNotice(toolbar, composeRoot, err.message || 'The AI service returned an error. Please try again.');
        } finally {
            isBusy = false;
            arrowBtn.disabled = false;
            const hasReply = Boolean(composeRoot.querySelector('[data-ai-reply="true"]'));
            setMainButtonState(mainBtn, false, hasReply ? 'Regenerate' : 'AI reply');
        }
    };

    mainBtn.addEventListener('click', handleGenerate);
    summarizeBtn.addEventListener('click', handleSummarize);
    shortenBtn.addEventListener('click', () => handleRefine('shorten'));
    formalBtn.addEventListener('click', () => handleRefine('more_formal'));

    toolbar.insertBefore(controls, toolbar.firstChild);
}

function scheduleSelectorHealthCheck() {
    if (selectorHealthReported || selectorHealthTimer) return;
    selectorHealthTimer = setTimeout(() => {
        selectorHealthTimer = null;
        if (selectorHealthReported) return;
        if (MailWiseLib.hasComposeWithoutToolbar(document)) {
            selectorHealthReported = true;
            const composeBox = document.querySelector(MailWiseLib.GMAIL_SELECTORS.composeBody);
            const host = composeBox?.closest(MailWiseLib.GMAIL_SELECTORS.composeDialog) || composeBox?.parentElement;
            if (host) {
                const notice = document.createElement('div');
                notice.className = 'mw-notice';
                notice.textContent = "MailWise couldn't attach to this compose window — Gmail may have changed.";
                host.appendChild(notice);
            }
        }
    }, 3000);
}

const observer = new MutationObserver((mutations) => {
    let sawComposeBody = false;
    for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            if (node.matches(MailWiseLib.GMAIL_SELECTORS.composeBody)
                || node.querySelector(MailWiseLib.GMAIL_SELECTORS.composeBody)) {
                sawComposeBody = true;
            }
            const toolbars = node.matches(MailWiseLib.GMAIL_SELECTORS.composeToolbar)
                ? [node]
                : Array.from(node.querySelectorAll(MailWiseLib.GMAIL_SELECTORS.composeToolbar));
            if (toolbars.length > 0) {
                setTimeout(() => {
                    toolbars.forEach(injectControls);
                }, 500);
            }
        }
    }
    if (sawComposeBody) {
        scheduleSelectorHealthCheck();
    }
});

observer.observe(document.body, { childList: true, subtree: true });
