const API_URL = 'https://demo-deployment-latest-9em1.onrender.com/api/email/generate';

const TONES = [
    { value: '', label: 'Default' },
    { value: 'professional', label: 'Professional' },
    { value: 'casual', label: 'Casual' },
    { value: 'friendly', label: 'Friendly' },
];

const LENGTHS = [
    { value: '', label: 'Default' },
    { value: 'short', label: 'Short' },
    { value: 'medium', label: 'Medium' },
    { value: 'detailed', label: 'Detailed' },
];

const GMAIL_SELECTORS = {
    // Popup compose or popped-out reply dialog container
    composeDialog: '[role="dialog"]',
    // Editable message body inside a compose area
    composeBody: '[role="textbox"][g_editable="true"]',
    // Compose bottom toolbar row; avoids generic [role="toolbar"] and inner .gU.Up
    composeToolbar: '.btC, .aDh',
    // Subject input field inside a compose window
    subjectInput: 'input[name="subjectbox"]',
    // Individual message bodies in an open email thread
    threadMessages: '.a3s.aiL',
    // Quoted parent message inside a reply compose box
    quotedReply: '.gmail_quote',
    // Gmail signature block excluded when reading compose notes
    signature: '.gmail_signature, [data-smartmail="gmail_signature"]',
    // Fallback message or quoted containers when .a3s.aiL is absent
    replyFallback: '.h7, .gmail_quote',
};

const MAX_THREAD_MESSAGES = 3;

function createSelect(options) {
    const select = document.createElement('select');
    select.style.marginRight = '6px';
    select.style.padding = '4px 6px';
    select.style.borderRadius = '4px';
    select.style.border = '1px solid #dadce0';
    select.style.fontSize = '12px';
    select.style.backgroundColor = '#fff';
    for (const opt of options) {
        const optionEl = document.createElement('option');
        optionEl.value = opt.value;
        optionEl.textContent = opt.label;
        select.appendChild(optionEl);
    }
    return select;
}

function createAIButton() {
    const button = document.createElement('div');
    button.className = 'T-I J-J5-Ji aoO v7 T-I-atl L3 ai-reply-button';
    button.style.marginRight = '6px';
    button.textContent = 'AI Reply';
    button.setAttribute('role', 'button');
    button.setAttribute('data-tooltip', 'Generate AI Reply');
    return button;
}

function showInlineNotice(toolbar, message) {
    const existing = toolbar.parentElement?.querySelector('.ai-reply-notice');
    if (existing) existing.remove();

    const notice = document.createElement('div');
    notice.className = 'ai-reply-notice';
    notice.textContent = message;
    notice.style.color = '#d93025';
    notice.style.fontSize = '12px';
    notice.style.marginTop = '4px';
    toolbar.parentElement?.appendChild(notice);
    setTimeout(() => notice.remove(), 4000);
}

function findComposeRoot(toolbar) {
    const dialog = toolbar.closest(GMAIL_SELECTORS.composeDialog);
    if (dialog) {
        return dialog.querySelector(GMAIL_SELECTORS.composeBody) ? dialog : null;
    }
    let current = toolbar.parentElement;
    while (current && current !== document.body) {
        if (current.querySelector(GMAIL_SELECTORS.composeBody)) {
            return current;
        }
        current = current.parentElement;
    }
    return null;
}

function readThreadMessages(root) {
    const messages = Array.from(root.querySelectorAll(GMAIL_SELECTORS.threadMessages))
        .map((el) => el.innerText.trim())
        .filter(Boolean);
    if (messages.length > 0) {
        return messages.slice(-MAX_THREAD_MESSAGES).join('\n\n---\n\n');
    }
    const fallback = root.querySelector(GMAIL_SELECTORS.replyFallback);
    return fallback ? fallback.innerText.trim() : '';
}

function readComposeNotes(composeRoot) {
    const composeBox = composeRoot.querySelector(GMAIL_SELECTORS.composeBody);
    if (!composeBox) return '';

    const clone = composeBox.cloneNode(true);
    clone.querySelectorAll(`[data-ai-reply="true"], ${GMAIL_SELECTORS.signature}`)
        .forEach((el) => el.remove());
    return clone.textContent.trim();
}

function buildRequestContext(composeRoot) {
    const isDialog = composeRoot.matches(GMAIL_SELECTORS.composeDialog);

    if (!isDialog) {
        // Inline reply lives inside the open thread view
        const threadText = readThreadMessages(document);
        return {
            emailContent: threadText || 'Reply to this email thread.',
            mode: 'reply',
        };
    }

    const quoted = composeRoot.querySelector(GMAIL_SELECTORS.quotedReply);
    if (quoted && quoted.innerText.trim()) {
        // Popped-out reply dialog carries its own quoted thread
        return {
            emailContent: quoted.innerText.trim(),
            mode: 'reply',
        };
    }

    // New-email dialog with no quoted text: use subject + typed notes, ignoring background thread
    const subjectInput = composeRoot.querySelector(GMAIL_SELECTORS.subjectInput);
    const subject = subjectInput?.value?.trim() || '';
    const notes = readComposeNotes(composeRoot);
    if (!subject && !notes) {
        return null;
    }

    const parts = [];
    if (subject) parts.push(`Subject: ${subject}`);
    if (notes) parts.push(`Notes: ${notes}`);
    return {
        emailContent: parts.join('\n'),
        mode: 'compose',
    };
}

function insertGeneratedReply(composeBox, generatedReply) {
    const existing = composeBox.querySelector('[data-ai-reply="true"]');
    if (existing) {
        existing.textContent = generatedReply;
    } else {
        const replyBlock = document.createElement('div');
        replyBlock.setAttribute('data-ai-reply', 'true');
        replyBlock.style.whiteSpace = 'pre-wrap';
        replyBlock.textContent = generatedReply;
        composeBox.insertBefore(replyBlock, composeBox.firstChild);
    }
    composeBox.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

function injectControls(toolbar) {
    const composeRoot = findComposeRoot(toolbar);
    if (!composeRoot || toolbar.querySelector('.ai-reply-controls')) {
        return;
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'ai-reply-controls';
    wrapper.style.display = 'inline-flex';
    wrapper.style.alignItems = 'center';

    const toneSelect = createSelect(TONES);
    const lengthSelect = createSelect(LENGTHS);
    const button = createAIButton();

    let isLoading = false;
    button.addEventListener('click', async () => {
        if (isLoading) return;
        isLoading = true;
        button.textContent = 'Generating...';
        button.style.pointerEvents = 'none';

        try {
            const context = buildRequestContext(composeRoot);
            if (!context) {
                showInlineNotice(toolbar, 'Add a subject or a few notes first');
                button.textContent = 'AI Reply';
                return;
            }
            const { emailContent, mode } = context;
            const response = await fetch(API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    emailContent,
                    tone: toneSelect.value,
                    length: lengthSelect.value,
                    mode,
                }),
            });

            if (!response.ok) {
                let errorMessage = `Request failed (${response.status})`;
                try {
                    const errBody = await response.json();
                    if (errBody?.error) errorMessage = errBody.error;
                } catch {
                    // Non-JSON error body; keep status fallback
                }
                throw new Error(errorMessage);
            }

            const generatedReply = await response.text();
            const composeBox = composeRoot.querySelector(GMAIL_SELECTORS.composeBody);
            if (!composeBox) {
                throw new Error('Could not find Gmail compose box.');
            }
            insertGeneratedReply(composeBox, generatedReply);
            button.textContent = 'Regenerate';
        } catch (err) {
            showInlineNotice(toolbar, err.message || 'Failed to generate reply.');
            button.textContent = 'AI Reply';
        } finally {
            isLoading = false;
            button.style.pointerEvents = 'auto';
        }
    });

    wrapper.appendChild(button);
    wrapper.appendChild(toneSelect);
    wrapper.appendChild(lengthSelect);
    toolbar.insertBefore(wrapper, toolbar.firstChild);
}

const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            const toolbars = node.matches(GMAIL_SELECTORS.composeToolbar)
                ? [node]
                : Array.from(node.querySelectorAll(GMAIL_SELECTORS.composeToolbar));
            if (toolbars.length > 0) {
                setTimeout(() => {
                    toolbars.forEach(injectControls);
                }, 500);
            }
        }
    }
});

observer.observe(document.body, { childList: true, subtree: true });
