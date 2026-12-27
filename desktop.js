document.addEventListener("DOMContentLoaded", async () => {
    "use strict";

    // ==========================================
    // 1. NEON AUTH
    // ==========================================

    let auth = null;

    try {
        const { createAuthClient } = await import(
            "https://esm.sh/@neon/auth"
        );

        auth = createAuthClient(
            "https://ep-green-truth-beefnfrj.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth"
        );
    } catch (error) {
        console.error("Neon Auth error:", error);
    }

    // ==========================================
    // 2. ELEMENTS
    // ==========================================

    const explorer = document.getElementById("file-explorer-app");
    const settings = document.getElementById("settings-app");
    const editor = document.getElementById("text-editor-app");
    const bmail = document.getElementById("bmail-app");
    const bmessage = document.getElementById("bmessage-app");

    const editorArea = editor?.querySelector("textarea");

    // ==========================================
// APPLICATION MANAGEMENT
// ==========================================

window.openapp = function (appName) {

    const apps = [
        explorer,
        settings,
        editor,
        bmail,
        bmessage
    ];

    apps.forEach(app => {
        if (app) app.style.display = "none";
    });

    switch (appName) {

        case "file-explorer":
            if (explorer) explorer.style.display = "block";
            break;

        case "settings":
            if (settings) settings.style.display = "flex";
            break;

        case "text-editor":
            if (editor) {
                editor.style.display = "block";
                editorArea?.focus();
            }
            break;

        case "bmail":
            if (bmail) {
                bmail.style.display = "flex";
                showFolder("inbox");
            }
            break;

        case "bmessage":
            if (bmessage) {
                bmessage.style.display = "flex";

                if (typeof loadBMessageConversations === "function") {
                    loadBMessageConversations();
                }

                if (typeof connectBMessageSocket === "function") {
                    connectBMessageSocket();
                }
            }
            break;
    }
};

    // ==========================================
    // 3. WINDOW MANAGEMENT
    // ==========================================

    function setupWindow(
        windowElement,
        titleSelector,
        closeSelector,
        minimizeSelector,
        maximizeSelector
    ) {
        if (!windowElement) return;

        const title = windowElement.querySelector(titleSelector);
        const close = windowElement.querySelector(closeSelector);
        const minimize = windowElement.querySelector(minimizeSelector);
        const maximize = windowElement.querySelector(maximizeSelector);

        if (getComputedStyle(windowElement).position === "static") {
            windowElement.style.position = "absolute";
        }

        close?.addEventListener("click", () => {
            windowElement.style.display = "none";
        });

        minimize?.addEventListener("click", () => {
            windowElement.style.display = "none";
        });

        let maximized = false;
        let previousSize = null;

        maximize?.addEventListener("click", () => {
            if (!maximized) {
                const rect = windowElement.getBoundingClientRect();

                previousSize = {
                    top: rect.top,
                    left: rect.left,
                    width: rect.width,
                    height: rect.height,
                    position: getComputedStyle(windowElement).position,
                    borderRadius: windowElement.style.borderRadius
                };

                windowElement.style.position = "fixed";
                windowElement.style.top = "44px";
                windowElement.style.left = "0";
                windowElement.style.width = "100vw";
                windowElement.style.height = "calc(100vh - 44px)";
                windowElement.style.borderRadius = "0";

                maximize.textContent = "Restore";
                maximized = true;
            } else {
                if (!previousSize) return;

                windowElement.style.position = previousSize.position;
                windowElement.style.top = previousSize.top + "px";
                windowElement.style.left = previousSize.left + "px";
                windowElement.style.width = previousSize.width + "px";
                windowElement.style.height = previousSize.height + "px";
                windowElement.style.borderRadius =
                    previousSize.borderRadius;

                maximize.textContent = "Maximize";
                maximized = false;
            }
        });

        // DRAGGING

        let dragging = false;
        let offsetX = 0;
        let offsetY = 0;

        title?.addEventListener("pointerdown", event => {
            if (maximized || event.button !== 0) return;

            if (event.target.closest(
                "button, input, select, textarea"
            )) return;

            dragging = true;

            const rect = windowElement.getBoundingClientRect();

            offsetX = event.clientX - rect.left;
            offsetY = event.clientY - rect.top;

            title.setPointerCapture(event.pointerId);
            event.preventDefault();
        });

        title?.addEventListener("pointermove", event => {
            if (!dragging || maximized) return;

            let x = event.clientX - offsetX;
            let y = event.clientY - offsetY;

            x = Math.max(
                0,
                Math.min(
                    x,
                    window.innerWidth - windowElement.offsetWidth
                )
            );

            y = Math.max(
                44,
                Math.min(
                    y,
                    window.innerHeight - 50
                )
            );

            windowElement.style.left = x + "px";
            windowElement.style.top = y + "px";
        });

        function stopDragging() {
            dragging = false;
        }

        title?.addEventListener("pointerup", stopDragging);
        title?.addEventListener("pointercancel", stopDragging);
        title?.addEventListener("lostpointercapture", stopDragging);
    }
    // ==========================================
// 7. FILE STORAGE
// ==========================================

const STORAGE_KEY = "bos_files";

const folders = [
    "Documents",
    "Downloads",
    "Pictures",
    "Videos",
    "Music",
    "Cloud"
];

function getFiles() {
    try {
        const files = JSON.parse(
            localStorage.getItem(STORAGE_KEY)
        ) || {};

        folders.forEach(folder => {
            if (!Array.isArray(files[folder])) {
                files[folder] = [];
            }
        });

        return files;
    } catch (error) {
        console.error("Storage error:", error);

        const files = {};
        folders.forEach(folder => {
            files[folder] = [];
        });

        return files;
    }
}

function saveFiles(files) {
    localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(files)
    );
}

saveFiles(getFiles());

// ==========================================
// 8. BOS STORAGE API
// ==========================================

window.BOSStorage = {
    getFiles,

    getFolder(folder) {
        return getFiles()[folder] || [];
    },

    addFile(folder, name, content = "") {
        if (!folders.includes(folder)) {
            throw new Error("Invalid folder.");
        }

        const files = getFiles();

        const file = {
            id: crypto.randomUUID(),
            name,
            content,
            created: new Date().toISOString(),
            modified: new Date().toISOString()
        };

        files[folder].push(file);
        saveFiles(files);

        return file;
    },

    deleteFile(folder, id) {
        const files = getFiles();

        if (!files[folder]) return;

        files[folder] = files[folder].filter(
            file => file.id !== id
        );

        saveFiles(files);
    },

    updateFile(folder, id, content) {
        const files = getFiles();

        const file = files[folder]?.find(
            file => file.id === id
        );

        if (!file) return false;

        file.content = content;
        file.modified = new Date().toISOString();

        saveFiles(files);

        return true;
    }
};

// ==========================================
// 9. FILE EXPLORER
// ==========================================

let currentFolder = "Documents";
let currentFile = null;

function renderFiles(folder) {
    const container = document.querySelector(
        "." + folder.toLowerCase() + "-section"
    );

    if (!container) return;

    let list = container.querySelector(".bos-file-list");

    if (!list) {
        list = document.createElement("div");
        list.className = "bos-file-list";
        container.appendChild(list);
    }

    list.replaceChildren();

    const files = BOSStorage.getFolder(folder);

    if (files.length === 0) {
        const empty = document.createElement("p");
        empty.textContent = "This folder is empty.";
        list.appendChild(empty);
        return;
    }

    files.forEach(file => {
        const item = document.createElement("div");
        item.className = "bos-file-item";

        const openButton = document.createElement("button");
        openButton.textContent = "📄 " + file.name;

        openButton.addEventListener("click", () => {
            openFileInEditor(folder, file.id);
        });

        const deleteButton = document.createElement("button");
        deleteButton.textContent = "Delete";

        deleteButton.addEventListener("click", () => {
            if (!confirm("Delete " + file.name + "?")) return;

            BOSStorage.deleteFile(folder, file.id);

            if (
                currentFile?.id === file.id &&
                currentFile?.folder === folder
            ) {
                currentFile = null;
            }

            renderFiles(folder);
        });

        item.append(openButton, deleteButton);
        list.appendChild(item);
    });
}

// ==========================================
// 10. OPEN FOLDER
// ==========================================

window.openSection = function (sectionName) {
    if (!folders.includes(sectionName)) return;

    currentFolder = sectionName;

    folders.forEach(folder => {
        const section = document.querySelector(
            "." + folder.toLowerCase() + "-section"
        );

        if (section) {
            section.style.display = "none";
        }
    });

    const selected = document.querySelector(
        "." + sectionName.toLowerCase() + "-section"
    );

    if (selected) {
        selected.style.display = "block";
        renderFiles(sectionName);
    }
};

// ==========================================
// 11. CREATE FILE
// ==========================================

document.querySelector(".new-file-button")
    ?.addEventListener("click", () => {
        const name = prompt("Enter file name:");

        if (!name?.trim()) return;

        const file = BOSStorage.addFile(
            currentFolder,
            name.trim(),
            ""
        );

        renderFiles(currentFolder);

        openFileInEditor(currentFolder, file.id);
    });

// ==========================================
// 12. OPEN FILE IN EDITOR
// ==========================================

function openFileInEditor(folder, id) {
    const file = BOSStorage.getFolder(folder).find(
        file => file.id === id
    );

    if (!file) return;

    currentFile = {
        folder,
        id
    };

    const area = document.querySelector(
        "#text-editor-app textarea"
    );

    if (area) {
        area.value = file.content;
    }

    openapp("text-editor");
}

// ==========================================
// 13. OPEN EDITOR BUTTON
// ==========================================

document.querySelector(".open-editor-button")
    ?.addEventListener("click", () => {
        if (!currentFile) {
            alert("Select a file first.");
            return;
        }

        openFileInEditor(
            currentFile.folder,
            currentFile.id
        );
    });

// ==========================================
// 14. SAVE FILE
// ==========================================

function saveEditorFile() {
    const area = document.querySelector(
        "#text-editor-app textarea"
    );

    if (!currentFile || !area) {
        alert("No file is currently open.");
        return false;
    }

    const saved = BOSStorage.updateFile(
        currentFile.folder,
        currentFile.id,
        area.value
    );

    if (saved) {
        renderFiles(currentFile.folder);
        return true;
    }

    alert("Unable to save file.");
    return false;
}

// ==========================================
// 15. DELETE SELECTED FILE
// ==========================================

document.querySelector(".delete-file-button")
    ?.addEventListener("click", () => {
        if (!currentFile) {
            alert("No file selected.");
            return;
        }

        if (!confirm("Delete the currently selected file?")) {
            return;
        }

        BOSStorage.deleteFile(
            currentFile.folder,
            currentFile.id
        );

        currentFile = null;

        const area = document.querySelector(
            "#text-editor-app textarea"
        );

        if (area) area.value = "";

        renderFiles(currentFolder);
    });

// ==========================================
// 16. FOLDER BUTTONS
// ==========================================

document.querySelector(".new-folder-button")
    ?.addEventListener("click", () => {
        alert("Custom folders are not supported yet.");
    });

document.querySelector(".delete-folder-button")
    ?.addEventListener("click", () => {
        alert("Built-in folders cannot be deleted.");
    });

// ==========================================
// 17. TEXT EDITOR SAVE BUTTON
// ==========================================

const editorTitle = document.querySelector(
    ".text-editor-title"
);

const saveButton = document.createElement("button");

saveButton.className = "save-text-editor-button";
saveButton.textContent = "Save";

editorTitle?.appendChild(saveButton);

saveButton.addEventListener("click", () => {
    if (saveEditorFile()) {
        saveButton.textContent = "Saved!";

        setTimeout(() => {
            saveButton.textContent = "Save";
        }, 1500);
    }
});

// ==========================================
// CTRL + S KEYBOARD SHORTCUT
// ==========================================

editorArea?.addEventListener("keydown", event => {
    if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "s"
    ) {
        event.preventDefault();

        if (saveEditorFile()) {
            saveButton.textContent = "Saved!";

            setTimeout(() => {
                saveButton.textContent = "Save";
            }, 1500);
        }
    }
});
// ==========================================
// 18. BMAIL WINDOW
// ==========================================

setupWindow(
    bmail,
    ".bmail-title",
    ".close-bmail-button",
    ".minimize-bmail-button",
    ".maximize-bmail-button"
);

document.querySelector(".bmail-desktop-icon")
    ?.addEventListener("click", () => openapp("bmail"));

// ==========================================
// 19. BMAIL ELEMENTS
// ==========================================

const mailList = bmail?.querySelector(".bmail-list");
const mailReader = bmail?.querySelector(".bmail-reader");
const mailForm = bmail?.querySelector(".bmail-form");
const mailStatus = bmail?.querySelector(".bmail-status");

let mailFolder = "inbox";
let openMessage = null;
let mailView = 0;

// ==========================================
// 20. BMAIL PANEL MANAGEMENT
// ==========================================

function showMailPanel(panel) {
    [mailList, mailReader, mailForm].forEach(element => {
        if (element) {
            element.hidden = element !== panel;
        }
    });

    if (mailStatus) {
        mailStatus.textContent = "";
    }
}

// ==========================================
// 21. API CONFIGURATION
// ==========================================

const API_URL =
    location.hostname === "bos2.onrender.com" ||
    location.port === "5500"
        ? "https://bos-test-production.up.railway.app"
        : "";

// ==========================================
// 22. SIGNED-IN USER
// ==========================================

async function signedIn() {
    if (!auth) {
        throw new Error("Neon Auth is unavailable.");
    }

    const session = await auth.getSession();

    const token = session?.data?.session?.token;
    const email = session?.data?.user?.email;

    if (!token || !email) {
        throw new Error("Sign in first.");
    }

    return {
        user: encodeURIComponent(email),
        headers: {
            Authorization: "Bearer " + token
        }
    };
}

// ==========================================
// 23. API REQUEST HANDLER
// ==========================================

async function apiRequest(route, path = "", options = {}) {
    const { user, headers } = await signedIn();

    const requestHeaders = { ...headers };

    if (options.body) {
        requestHeaders["Content-Type"] = "application/json";
    }

    const send = () => fetch(
        `${API_URL}/api/${route}/${user}${path}`,
        {
            ...options,
            headers: requestHeaders
        }
    );

    let response = await send();

    let data = response.status === 204
        ? null
        : await response.json();

    // Register account if necessary.
    if (data?.error === "User is not registered") {
        const registration = await fetch(
            `${API_URL}/api/user-data/${user}`,
            {
                method: "POST",
                headers: {
                    ...requestHeaders,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    userId: crypto.randomUUID()
                })
            }
        );

        if (!registration.ok) {
            throw new Error("Could not register Bmail account.");
        }

        response = await send();

        data = response.status === 204
            ? null
            : await response.json();
    }

    if (!response.ok) {
        throw new Error(
            data?.error || "Request failed."
        );
    }

    return data;
}

const mailRequest = (path, options) =>
    apiRequest("bmail", path, options);

// ==========================================
// 24. SHOW MAIL FOLDER
// ==========================================

async function showFolder(folder) {
    const view = ++mailView;

    mailFolder = folder;

    showMailPanel(mailList);

    mailList.replaceChildren();
    mailStatus.textContent = "Loading...";

    bmail.querySelector(".bmail-inbox-button")
        ?.classList.toggle("active", folder === "inbox");

    bmail.querySelector(".bmail-sent-button")
        ?.classList.toggle("active", folder === "sent");

    try {
        const { address, messages } =
            await mailRequest("/" + folder);

        if (view !== mailView) return;

        bmail.querySelector(".bmail-address").textContent =
            address;

        mailStatus.textContent = messages.length
            ? ""
            : "No mail here yet.";

        messages.forEach(message => {
            const row = document.createElement("button");

            row.className = "bmail-row";

            row.classList.toggle(
                "unread",
                folder === "inbox" && !message.read
            );

            const who = document.createElement("span");

            who.textContent = folder === "inbox"
                ? message.from
                : "To: " + message.to;

            const subject = document.createElement("span");

            subject.textContent =
                message.subject || "(no subject)";

            const date = document.createElement("span");

            date.textContent = new Date(
                message.createdAt
            ).toLocaleDateString();

            row.append(who, subject, date);

            row.addEventListener("click", () => {
                readMessage(message);
            });

            mailList.appendChild(row);
        });

    } catch (error) {
        if (view === mailView) {
            mailStatus.textContent = error.message;
        }
    }
}

// ==========================================
// 25. READ MESSAGE
// ==========================================

function readMessage(message) {
    mailView++;

    openMessage = message;

    showMailPanel(mailReader);

    mailReader.querySelector(".bmail-subject").textContent =
        message.subject || "(no subject)";

    mailReader.querySelector(".bmail-meta").textContent =
        `From ${message.from} to ${message.to}, ` +
        new Date(message.createdAt).toLocaleString();

    mailReader.querySelector(".bmail-text").textContent =
        message.body;

    if (mailFolder === "inbox" && !message.read) {
        mailRequest(
            `/inbox/${message.id}/read`,
            { method: "POST" }
        ).catch(error => {
            console.error("Bmail:", error);
        });
    }
}

// ==========================================
// 26. COMPOSE MESSAGE
// ==========================================

function composeMail(to = "", subject = "") {
    mailView++;

    mailForm.reset();

    mailForm.elements.to.value = to;

    mailForm.elements.subject.value =
        subject.slice(0, 200);

    showMailPanel(mailForm);

    mailForm.elements[to ? "body" : "to"].focus();
}

// ==========================================
// 27. BMAIL BUTTONS
// ==========================================

bmail.querySelector(".bmail-compose-button")
    ?.addEventListener("click", () => {
        composeMail();
    });

bmail.querySelector(".bmail-inbox-button")
    ?.addEventListener("click", () => {
        showFolder("inbox");
    });

bmail.querySelector(".bmail-sent-button")
    ?.addEventListener("click", () => {
        showFolder("sent");
    });

bmail.querySelector(".bmail-refresh-button")
    ?.addEventListener("click", () => {
        showFolder(mailFolder);
    });

// ==========================================
// 28. REPLY
// ==========================================

bmail.querySelector(".bmail-reply-button")
    ?.addEventListener("click", () => {
        if (!openMessage) return;

        const subject = openMessage.subject || "";

        composeMail(
            mailFolder === "inbox"
                ? openMessage.from
                : openMessage.to,

            subject.startsWith("Re: ")
                ? subject
                : "Re: " + subject
        );
    });

// ==========================================
// 29. DELETE EMAIL
// ==========================================

bmail.querySelector(".bmail-delete-button")
    ?.addEventListener("click", async () => {
        if (!openMessage) return;

        if (!confirm("Delete this message?")) return;

        try {
            await mailRequest(
                `/${mailFolder}/${openMessage.id}`,
                { method: "DELETE" }
            );

            openMessage = null;

            showFolder(mailFolder);

        } catch (error) {
            mailStatus.textContent = error.message;
        }
    });

// ==========================================
// 30. SEND EMAIL
// ==========================================

mailForm?.addEventListener("submit", async event => {
    event.preventDefault();

    const view = mailView;

    const button = mailForm.querySelector("button");

    button.disabled = true;

    mailStatus.textContent = "Sending...";

    try {
        await mailRequest("", {
            method: "POST",

            body: JSON.stringify(
                Object.fromEntries(
                    new FormData(mailForm)
                )
            )
        });

        if (view === mailView) {
            await showFolder("sent");
        }

    } catch (error) {
        mailStatus.textContent = error.message;

    } finally {
        button.disabled = false;
    }
});

// ==========================================
// 31. SETTINGS ACCOUNT ELEMENTS
// ==========================================

const accountForm = document.querySelector(".account-form");

const accountAddress = document.querySelector(
    ".account-address"
);

const accountStatus = document.querySelector(
    ".account-status"
);

const accountRole = document.querySelector(
    ".account-role"
);

const rolesPanel = document.querySelector(
    ".roles-panel"
);

// ==========================================
// 32. ROLE BADGES
// ==========================================

function roleBadge(element, role) {
    if (!element) return;

    element.textContent = role;
    element.dataset.role = role;
}

// ==========================================
// 33. SHOW MEMBERS
// ==========================================

function showMembers(members, myRole) {
    const rows = members.map(({ bmail: address, role }) => {
        const row = document.createElement("li");

        const name = document.createElement("span");

        name.textContent = address;

        row.append(name);

        const choices = myRole === "owner"
            ? ["admin", "tester", "user"]
            : ["tester", "user"];

        if (!choices.includes(role)) {
            const badge = document.createElement("span");

            badge.className = "role-badge";

            roleBadge(badge, role);

            row.append(badge);

            return row;
        }

        const select = document.createElement("select");

        select.setAttribute(
            "aria-label",
            "Role for " + address
        );

        choices.forEach(choice => {
            select.add(new Option(choice, choice));
        });

        select.value = role;

        select.addEventListener("change", async () => {
            const previousRole = role;

            select.disabled = true;

            try {
                const updated = await apiRequest(
                    "roles",
                    "",
                    {
                        method: "PATCH",

                        body: JSON.stringify({
                            bmail: address,
                            role: select.value
                        })
                    }
                );

                showMembers(updated, myRole);

                accountStatus.textContent = "Role saved.";

            } catch (error) {
                select.value = previousRole;
                select.disabled = false;

                accountStatus.textContent = error.message;
            }
        });

        row.append(select);

        return row;
    });

    rolesPanel.querySelector(".roles-list")
        .replaceChildren(...rows);

    rolesPanel.hidden = false;
}

// ==========================================
// 34. LOAD ACCOUNT
// ==========================================

async function showAccount() {
    accountStatus.textContent = "";

    rolesPanel.hidden = true;

    try {
        const account = await apiRequest("user-data");

        accountAddress.textContent = account.bmail;

        roleBadge(accountRole, account.role);

        if (
            account.role === "owner" ||
            account.role === "admin"
        ) {
            showMembers(
                await apiRequest("roles"),
                account.role
            );
        }

    } catch (error) {
        accountStatus.textContent = error.message;
    }
}

// ==========================================
// 35. UPDATE ACCOUNT
// ==========================================

accountForm?.addEventListener("submit", async event => {
    event.preventDefault();

    const button = accountForm.querySelector("button");

    button.disabled = true;

    accountStatus.textContent = "Saving...";

    try {
        const account = await apiRequest(
            "user-data",
            "",
            {
                method: "PATCH",

                body: JSON.stringify({
                    name: accountForm.elements.name.value
                })
            }
        );

        accountAddress.textContent = account.bmail;

        bmail.querySelector(".bmail-address").textContent =
            account.bmail;

        accountForm.reset();

        await showAccount();

        accountStatus.textContent = "Address changed.";

    } catch (error) {
        accountStatus.textContent = error.message;

    } finally {
        button.disabled = false;
    }
});
// ==========================================
// 36. SETTINGS NAVIGATION
// ==========================================

window.openSection2 = function (sectionName) {

    const sections = [
        "General",
        "Account",
        "Appearance",
        "Privacy",
        "Advanced",
        "About"
    ];

    if (!sections.includes(sectionName)) return;

    if (sectionName === "Account") {
        showAccount();
    }

    sections.forEach(name => {

        const section = document.querySelector(
            "." + name.toLowerCase() + "-section"
        );

        if (section) {
            section.style.display = "none";
        }

    });

    const selected = document.querySelector(
        "." + sectionName.toLowerCase() + "-section"
    );

    if (selected) {
        selected.style.display = "block";
    }

};

// ==========================================
// 37. START MENU
// ==========================================

document.querySelector(".menu-button")
    ?.addEventListener("click", () => {

        let menu = document.querySelector(".bos-start-menu");

        if (menu) {
            menu.remove();
            return;
        }

        menu = document.createElement("div");
        menu.className = "bos-start-menu";

        const apps = [
            ["File Explorer", "file-explorer"],
            ["Settings", "settings"],
            ["Text Editor", "text-editor"],
            ["Bmail", "bmail"],
            ["BMessage", "bmessage"]
        ];

        apps.forEach(([name, app]) => {

            const button = document.createElement("button");

            button.textContent = name;

            button.addEventListener("click", () => {

                openapp(app);

                menu.remove();

            });

            menu.appendChild(button);

        });

        document.body.appendChild(menu);

    });

// ==========================================
// 38. WIFI
// ==========================================

const wifiButton = document.querySelector(".wifi-button");

let wifiEnabled =
    localStorage.getItem("bos_wifi") !== "false";

function updateWifi() {

    if (!wifiButton) return;

    wifiButton.textContent = wifiEnabled
        ? "Wifi: On"
        : "Wifi: Off";

    localStorage.setItem(
        "bos_wifi",
        String(wifiEnabled)
    );

}

updateWifi();

wifiButton?.addEventListener("click", () => {

    wifiEnabled = !wifiEnabled;

    updateWifi();

});

// ==========================================
// 39. PREFERENCES
// ==========================================

const PREFERENCES_KEY = "bos_settings";

const defaultPreferences = {

    clock24: false,

    seconds: true,

    showDate: true,

    wallpaper: "nebula",

    largeText: false,

    confirmLogout: true

};

let preferences = {
    ...defaultPreferences
};

try {

    const savedPreferences = JSON.parse(
        localStorage.getItem(PREFERENCES_KEY)
    );

    if (
        savedPreferences &&
        typeof savedPreferences === "object"
    ) {
        Object.assign(
            preferences,
            savedPreferences
        );
    }

} catch (error) {

    console.error("Settings error:", error);

}

const preferenceInputs = document.querySelectorAll(
    "[data-setting]"
);

// ==========================================
// 40. APPLY PREFERENCES
// ==========================================

function applyPreferences() {

    preferenceInputs.forEach(input => {

        const value = preferences[
            input.dataset.setting
        ];

        if (input.type === "checkbox") {

            input.checked = Boolean(value);

        } else if (value !== undefined) {

            input.value = value;

        }

    });

    document.body.dataset.wallpaper =
        preferences.wallpaper;

    document.documentElement.classList.toggle(
        "large-text",
        preferences.largeText
    );

}

// ==========================================
// 41. PREFERENCE INPUT EVENTS
// ==========================================

preferenceInputs.forEach(input => {

    input.addEventListener("change", () => {

        preferences[input.dataset.setting] =
            input.type === "checkbox"
                ? input.checked
                : input.value;

        localStorage.setItem(
            PREFERENCES_KEY,
            JSON.stringify(preferences)
        );

        applyPreferences();

        updateClock();

    });

});

// ==========================================
// 42. RESET SETTINGS
// ==========================================

document.querySelector(".reset-settings-button")
    ?.addEventListener("click", () => {

        preferences = {
            ...defaultPreferences
        };

        localStorage.removeItem(PREFERENCES_KEY);

        applyPreferences();

        updateClock();

    });

// ==========================================
// 43. CLEAR FILES
// ==========================================

document.querySelector(".clear-files-button")
    ?.addEventListener("click", () => {

        if (!confirm(
            "Delete every file saved in this browser? This can't be undone."
        )) {
            return;
        }

        localStorage.removeItem(STORAGE_KEY);

        location.reload();

    });

// ==========================================
// 44. INITIALIZE PREFERENCES
// ==========================================

applyPreferences();

// ==========================================
// 45. DESKTOP CLOCK
// ==========================================

const clock = document.querySelector(".top-bar p1");

function updateClock() {

    if (!clock) return;

    const now = new Date();

    const timeOptions = {

        hour: "numeric",

        minute: "2-digit",

        second: preferences.seconds
            ? "2-digit"
            : undefined,

        hourCycle: preferences.clock24
            ? "h23"
            : "h12"

    };

    const timeString = now.toLocaleTimeString(
        [],
        timeOptions
    );

    const dateString = now.toLocaleDateString(
        [],
        {
            dateStyle: "short"
        }
    );

    clock.textContent = preferences.showDate
        ? dateString + ", " + timeString
        : timeString;

}

updateClock();

setInterval(updateClock, 1000);

// ==========================================
// 46. LOGOUT
// ==========================================

document.querySelector(".logout-button")
    ?.addEventListener("click", async () => {

        if (
            preferences.confirmLogout &&
            !confirm("Are you sure you want to log out?")
        ) {
            return;
        }

        try {

            if (!auth) {
                throw new Error(
                    "Neon Auth is unavailable."
                );
            }

            const { error } = await auth.signOut();

            if (error) throw error;

            if (window.Cookies) {

                Cookies.remove("issignedin", {
                    path: "/"
                });

                Cookies.remove("useremail", {
                    path: "/"
                });

            }

            localStorage.removeItem("data");

            window.location.replace("login.html");

        } catch (error) {

            console.error("Logout failed:", error);

            alert(
                "Logout failed: " + error.message
            );

        }

    });
    // ==========================================
// 47. BMESSAGE - INITIALIZATION
// ==========================================



if (bmessage) {

    // ======================================
    // WINDOW CONTROLS
    // ======================================

    setupWindow(
        bmessage,
        ".bmessage-title",
        ".close-bmessage-button",
        ".minimize-bmessage-button",
        ".maximize-bmessage-button"
    );

    // ======================================
    // DESKTOP ICON
    // ======================================

    document.querySelector(".bmessage-desktop-icon")
        ?.addEventListener("click", () => {
            openapp("bmessage");
        });

    // ======================================
    // ELEMENTS
    // ======================================

    const bmSidebar = bmessage.querySelector(
        ".bmessage-conversations"
    );

    const bmMessages = bmessage.querySelector(
        ".bmessage-messages"
    );

    const bmEmpty = bmessage.querySelector(
        ".bmessage-empty"
    );

    const bmChat = bmessage.querySelector(
        ".bmessage-chat"
    );

    const bmForm = bmessage.querySelector(
        ".bmessage-send-form"
    );

    const bmSearch = bmessage.querySelector(
        ".bmessage-search"
    );

    const bmSearchResults = bmessage.querySelector(
        ".bmessage-search-results"
    );

    const bmTextarea = bmForm?.elements.body;

    const bmChatName = bmessage.querySelector(
        ".bmessage-chat-name"
    );

    const bmChatStatus = bmessage.querySelector(
        ".bmessage-chat-status"
    );

    const bmTyping = bmessage.querySelector(
        ".bmessage-typing"
    );

    // ======================================
    // ELEMENT VALIDATION
    // ======================================

    if (
        !bmSidebar ||
        !bmMessages ||
        !bmEmpty ||
        !bmChat ||
        !bmForm ||
        !bmSearch ||
        !bmSearchResults ||
        !bmTextarea
    ) {

        console.error(
            "BMessage: Required HTML elements are missing."
        );

    } else {

        // ==================================
        // 48. VISUAL STYLING
        // ==================================

        if (!document.getElementById("bmessage-js-style")) {

            const style = document.createElement("style");

            style.id = "bmessage-js-style";

            style.textContent = `

                #bmessage-app {
                    overflow: hidden;
                    min-width: 520px;
                    min-height: 350px;
                }

                #bmessage-app .bmessage-conversations {
                    overflow-y: auto;
                    scrollbar-width: thin;
                }

                #bmessage-app .bmessage-conversation {
                    display: flex;
                    flex-direction: column;
                    width: calc(100% - 12px);
                    margin: 3px 6px;
                    padding: 11px 13px;
                    gap: 5px;
                    border: 0;
                    border-radius: 7px;
                    text-align: left;
                    cursor: pointer;
                    transition: background .15s;
                }

                #bmessage-app .bmessage-conversation:hover {
                    background: rgba(128,128,128,.14);
                }

                #bmessage-app .bmessage-conversation.active {
                    background: rgba(110,110,255,.18);
                }

                #bmessage-app .bmessage-conversation strong {
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }

                #bmessage-app .bmessage-conversation small {
                    opacity: .65;
                }

                #bmessage-app .bmessage-messages {
                    overflow-y: auto;
                    display: flex;
                    flex-direction: column;
                    gap: 15px;
                    padding: 18px;
                    scroll-behavior: smooth;
                }

                #bmessage-app .bmessage-message {
                    display: grid;
                    grid-template-columns: 1fr auto;
                    gap: 5px 12px;
                    padding: 9px 12px;
                    border-radius: 8px;
                    transition: background .15s;
                }

                #bmessage-app .bmessage-message:hover {
                    background: rgba(128,128,128,.07);
                }

                #bmessage-app .bmessage-message strong {
                    font-size: 13px;
                }

                #bmessage-app .bmessage-message small {
                    opacity: .55;
                    font-size: 11px;
                }

                #bmessage-app .bmessage-message p {
                    grid-column: 1 / -1;
                    margin: 0;
                    white-space: pre-wrap;
                    overflow-wrap: anywhere;
                    line-height: 1.5;
                }

                #bmessage-app .bmessage-send-form {
                    display: flex;
                    gap: 9px;
                    padding: 12px;
                }

                #bmessage-app .bmessage-send-form textarea {
                    flex: 1;
                    min-width: 0;
                    resize: none;
                }

                #bmessage-app .bmessage-search-results {
                    position: relative;
                    z-index: 10;
                    max-height: 220px;
                    overflow-y: auto;
                }

                #bmessage-app .bmessage-search-result {
                    display: block;
                    width: 100%;
                    padding: 10px;
                    text-align: left;
                    cursor: pointer;
                }

                #bmessage-app .bmessage-typing {
                    min-height: 18px;
                    font-size: 12px;
                    opacity: .7;
                }

                #bmessage-app button:disabled {
                    opacity: .5;
                    cursor: not-allowed;
                }

            `;

            document.head.appendChild(style);

        }

        // ==================================
        // 49. BMESSAGE STATE
        // ==================================

        const bm = {

            conversations: [],

            current: null,

            messages: [],

            socket: null,

            typingTimer: null,

            reconnectTimer: null,

            typingUsers: new Map(),

            onlineUsers: new Set(),

            before: null,

            loading: false,

            searchRequest: 0,

            conversationRequest: 0,

            socketGeneration: 0,

            reconnectAttempts: 0

        };

        // ==================================
        // 50. API REQUEST
        // ==================================

        const bmRequest = (path, options = {}) =>
            apiRequest("bmessage", path, options);

        // ==================================
        // 51. STATUS
        // ==================================

        function bmStatus(message) {

            if (bmChatStatus) {
                bmChatStatus.textContent = message;
            }

        }

        // ==================================
        // 52. CHAT VISIBILITY
        // ==================================

        function bmShowChat() {

            bmEmpty.hidden = true;

            bmChat.hidden = false;

        }

        function bmShowEmpty() {

            bmEmpty.hidden = false;

            bmChat.hidden = true;

        }

        // ==================================
        // 53. SCROLL
        // ==================================

        function bmScrollBottom() {

            bmMessages.scrollTop =
                bmMessages.scrollHeight;

        }

        // ==================================
        // 54. WEBSOCKET SEND
        // ==================================

        function bmSendSocket(event) {

            if (
                bm.socket?.readyState === WebSocket.OPEN
            ) {

                bm.socket.send(
                    JSON.stringify(event)
                );

            }

        }

        // ==================================
        // 55. CONVERSATION NAME
        // ==================================

        function bmConversationName(conversation) {

            if (conversation.name) {
                return conversation.name;
            }

            return (conversation.members || [])
                .map(member => member.bmail)
                .join(", ");

        }

        // ==================================
        // 56. RENDER CONVERSATIONS
        // ==================================

        function bmRenderConversations() {

            bmSidebar.replaceChildren();

            bm.conversations.forEach(conversation => {

                const button =
                    document.createElement("button");

                button.className =
                    "bmessage-conversation";

                button.classList.toggle(
                    "active",
                    String(conversation.id) === bm.current
                );

                const name =
                    document.createElement("strong");

                name.textContent =
                    bmConversationName(conversation);

                const preview =
                    document.createElement("small");

                preview.textContent =
                    conversation.kind === "group"
                        ? "Group conversation"
                        : "Direct message";

                button.append(name, preview);

                button.addEventListener("click", () => {

                    openBMessageConversation(
                        conversation.id
                    );

                });

                bmSidebar.appendChild(button);

            });

        }

        // ==================================
        // 57. LOAD CONVERSATIONS
        // ==================================

        async function loadBMessageConversations() {

            try {

                const data = await bmRequest(
                    "/conversations"
                );

                bm.conversations =
                    data.conversations || [];

                bmRenderConversations();

                if (
                    bm.current &&
                    !bm.conversations.some(
                        item =>
                            String(item.id) === bm.current
                    )
                ) {

                    bm.current = null;

                    bmShowEmpty();

                }

            } catch (error) {

                bmStatus(error.message);

            }

        }

        console.log(
            "BMessage window initialized."
        );

    }

}
// ==========================================
// 23. INITIALIZE DESKTOP
// ==========================================

openSection("Documents");

openSection2("General");

console.log("BOS Desktop loaded successfully.");

});