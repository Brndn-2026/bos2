
document.addEventListener("DOMContentLoaded", async () => {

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

    const editorArea = editor?.querySelector("textarea");

    // ==========================================
    // 3. APPLICATION MANAGEMENT
    // ==========================================

    window.openapp = function (appName) {

        [explorer, settings, editor, bmail].forEach(app => {
            if (app) app.style.display = "none";
        });

        if (appName === "file-explorer" && explorer) {
            explorer.style.display = "block";
        }

        if (appName === "settings" && settings) {
            settings.style.display = "flex";
        }

        if (appName === "text-editor" && editor) {
            editor.style.display = "block";
            editorArea?.focus();
        }

        if (appName === "bmail" && bmail) {
            bmail.style.display = "flex";
            showFolder("inbox");
        }

    };

    // ==========================================
    // 4. DESKTOP BUTTONS
    // ==========================================

    document.querySelector(".file-explorer-button")
        ?.addEventListener("click", () => openapp("file-explorer"));

    document.querySelectorAll(".settings-button")
        .forEach(button => {
            button.addEventListener("click", () => openapp("settings"));
        });

    document.querySelector(".text-editor-desktop-icon")
        ?.addEventListener("click", () => openapp("text-editor"));

    // ==========================================
    // 5. WINDOW SYSTEM
    // ==========================================

    function setupWindow(windowElement, titleSelector,
        closeSelector, minimizeSelector, maximizeSelector) {

        if (!windowElement) return;

        const title = document.querySelector(titleSelector);
        const close = document.querySelector(closeSelector);
        const minimize = document.querySelector(minimizeSelector);
        const maximize = document.querySelector(maximizeSelector);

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
                    position: getComputedStyle(windowElement).position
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
                windowElement.style.borderRadius = "10px";

                maximize.textContent = "Maximize";

                maximized = false;
            }

        });

        // DRAGGING

        let dragging = false;
        let offsetX = 0;
        let offsetY = 0;

        title?.addEventListener("pointerdown", e => {

            if (e.target.closest("button")) return;
            if (maximized) return;

            dragging = true;

            const rect = windowElement.getBoundingClientRect();

            offsetX = e.clientX - rect.left;
            offsetY = e.clientY - rect.top;

            title.setPointerCapture(e.pointerId);

        });

        title?.addEventListener("pointermove", e => {

            if (!dragging) return;

            let x = e.clientX - offsetX;
            let y = e.clientY - offsetY;

            x = Math.max(
                0,
                Math.min(x, innerWidth - windowElement.offsetWidth)
            );

            y = Math.max(
                44,
                Math.min(y, innerHeight - 80)
            );

            windowElement.style.left = x + "px";
            windowElement.style.top = y + "px";

        });

        title?.addEventListener("pointerup", () => {
            dragging = false;
        });

        title?.addEventListener("pointercancel", () => {
            dragging = false;
        });

    }

    // ==========================================
    // 6. INITIALIZE WINDOWS
    // ==========================================

    setupWindow(
        explorer,
        ".file-explorer-title",
        ".close-file-explorer-button",
        ".minimize-file-explorer-button",
        ".maximize-file-explorer-button"
    );

    setupWindow(
        settings,
        ".settings-title",
        ".close-settings-button",
        ".minimize-settings-button",
        ".maximize-settings-button"
    );

    setupWindow(
        editor,
        ".text-editor-title",
        ".close-text-editor-button",
        ".minimize-text-editor-button",
        ".maximize-text-editor-button"
    );
    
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
    localStorage.setItem(STORAGE_KEY, JSON.stringify(files));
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

            if (currentFile?.id === file.id &&
                currentFile?.folder === folder) {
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

        if (section) section.style.display = "none";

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

    const editorArea = document.querySelector(
        "#text-editor-app textarea"
    );

    if (editorArea) {
        editorArea.value = file.content;
    }

    openapp("text-editor");

}

// ==========================================
// 13. OPEN IN EDITOR BUTTON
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

    const editorArea = document.querySelector(
        "#text-editor-app textarea"
    );

    if (!currentFile || !editorArea) {
        alert("No file is currently open.");
        return;
    }

    const saved = BOSStorage.updateFile(
        currentFile.folder,
        currentFile.id,
        editorArea.value
    );

    if (saved) {
        renderFiles(currentFile.folder);
        console.log("File saved.");
    } else {
        alert("Unable to save file.");
    }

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

        if (!confirm("Delete the currently selected file?")) return;

        BOSStorage.deleteFile(
            currentFile.folder,
            currentFile.id
        );

        currentFile = null;

        const editorArea = document.querySelector(
            "#text-editor-app textarea"
        );

        if (editorArea) editorArea.value = "";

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
// 17. TEXT EDITOR + SAVE BUTTON
// ==========================================

// Reuse editorArea and currentFile from earlier sections

const editorTitle = document.querySelector(".text-editor-title");

const saveButton = document.createElement("button");

saveButton.className = "save-text-editor-button";
saveButton.textContent = "Save";

// Add Save button to Text Editor title bar
editorTitle?.appendChild(saveButton);

// ==========================================
// SAVE FILE FUNCTION
// ==========================================

function saveEditorFile() {

    if (!currentFile || !editorArea) {
        alert("No file is currently open.");
        return;
    }

    const saved = BOSStorage.updateFile(
        currentFile.folder,
        currentFile.id,
        editorArea.value
    );

    if (saved) {

        renderFiles(currentFile.folder);

        saveButton.textContent = "Saved!";

        setTimeout(() => {
            saveButton.textContent = "Save";
        }, 1500);

        console.log("File saved successfully.");

    } else {

        alert("Could not save file.");

    }
}

// ==========================================
// SAVE BUTTON CLICK
// ==========================================

saveButton.addEventListener("click", () => {
    saveEditorFile();
});

// ==========================================
// CTRL + S KEYBOARD SHORTCUT
// ==========================================

editorArea?.addEventListener("keydown", e => {

    if ((e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "s") {

        e.preventDefault();

        saveEditorFile();
    }

});

// ==========================================
// BMAIL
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

const mailList = bmail.querySelector(".bmail-list");
const mailReader = bmail.querySelector(".bmail-reader");
const mailForm = bmail.querySelector(".bmail-form");
const mailStatus = bmail.querySelector(".bmail-status");

let mailFolder = "inbox";
let openMessage = null;
// Raised on every view change, so a slow reply can't overwrite a newer view.
let mailView = 0;

function showMailPanel(panel) {
    [mailList, mailReader, mailForm].forEach(element => {
        element.hidden = element !== panel;
    });
    mailStatus.textContent = "";
}

// Render and Live Server (port 5500) have no API, so they call the Node server on Railway.
const API_URL = location.hostname === "bos2.onrender.com" || location.port === "5500"
    ? "https://bos-test-production.up.railway.app"
    : "";

// The signed-in user's API path segment and request headers.
async function signedIn() {

    const session = await auth?.getSession();
    const token = session?.data?.session?.token;
    const email = session?.data?.user?.email;

    if (!token || !email) throw new Error("Sign in first.");

    return {
        user: encodeURIComponent(email),
        headers: { Authorization: "Bearer " + token }
    };
}

// Calls an API route as the signed-in user. Returns the response JSON.
async function apiRequest(route, path = "", options = {}) {

    const { user, headers } = await signedIn();
    if (options.body) headers["Content-Type"] = "application/json";

    const send = () => fetch(`${API_URL}/api/${route}/${user}${path}`, { ...options, headers });

    let response = await send();
    let data = response.status === 204 ? null : await response.json();

    // First use: give this account its bmail address, then try again.
    if (data?.error === "User is not registered") {
        await fetch(`${API_URL}/api/user-data/${user}`, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({ userId: crypto.randomUUID() })
        });
        response = await send();
        data = response.status === 204 ? null : await response.json();
    }

    if (!response.ok) throw new Error(data?.error || "Request failed.");

    return data;
}

const mailRequest = (path, options) => apiRequest("bmail", path, options);

async function showFolder(folder) {

    const view = ++mailView;
    mailFolder = folder;
    showMailPanel(mailList);
    mailList.replaceChildren();
    mailStatus.textContent = "Loading...";

    bmail.querySelector(".bmail-inbox-button")
        .classList.toggle("active", folder === "inbox");
    bmail.querySelector(".bmail-sent-button")
        .classList.toggle("active", folder === "sent");

    try {

        const { address, messages } = await mailRequest("/" + folder);
        if (view !== mailView) return;

        bmail.querySelector(".bmail-address").textContent = address;
        mailStatus.textContent = messages.length ? "" : "No mail here yet.";

        messages.forEach(message => {

            const row = document.createElement("button");
            row.className = "bmail-row";
            row.classList.toggle("unread", folder === "inbox" && !message.read);

            const who = document.createElement("span");
            who.textContent = folder === "inbox"
                ? message.from
                : "To: " + message.to;

            const subject = document.createElement("span");
            subject.textContent = message.subject || "(no subject)";

            const date = document.createElement("span");
            date.textContent = new Date(message.createdAt).toLocaleDateString();

            row.append(who, subject, date);
            row.addEventListener("click", () => readMessage(message));
            mailList.appendChild(row);

        });

    } catch (error) {
        if (view === mailView) mailStatus.textContent = error.message;
    }

}

function readMessage(message) {

    mailView++;
    openMessage = message;
    showMailPanel(mailReader);

    mailReader.querySelector(".bmail-subject").textContent =
        message.subject || "(no subject)";
    mailReader.querySelector(".bmail-meta").textContent =
        `From ${message.from} to ${message.to}, ` +
        new Date(message.createdAt).toLocaleString();
    mailReader.querySelector(".bmail-text").textContent = message.body;

    if (mailFolder === "inbox" && !message.read) {
        mailRequest(`/inbox/${message.id}/read`, { method: "POST" })
            .catch(error => console.error("Bmail:", error));
    }

}

function composeMail(to = "", subject = "") {
    mailView++;
    mailForm.reset();
    mailForm.elements.to.value = to;
    mailForm.elements.subject.value = subject.slice(0, 200);
    showMailPanel(mailForm);
    mailForm.elements[to ? "body" : "to"].focus();
}

bmail.querySelector(".bmail-compose-button")
    .addEventListener("click", () => composeMail());

bmail.querySelector(".bmail-inbox-button")
    .addEventListener("click", () => showFolder("inbox"));

bmail.querySelector(".bmail-sent-button")
    .addEventListener("click", () => showFolder("sent"));

bmail.querySelector(".bmail-refresh-button")
    .addEventListener("click", () => showFolder(mailFolder));

bmail.querySelector(".bmail-reply-button")
    .addEventListener("click", () => {
        const subject = openMessage.subject;
        composeMail(
            mailFolder === "inbox" ? openMessage.from : openMessage.to,
            subject.startsWith("Re: ") ? subject : "Re: " + subject
        );
    });

bmail.querySelector(".bmail-delete-button")
    .addEventListener("click", async () => {

        if (!confirm("Delete this message?")) return;

        try {
            await mailRequest(`/${mailFolder}/${openMessage.id}`, {
                method: "DELETE"
            });
            showFolder(mailFolder);
        } catch (error) {
            mailStatus.textContent = error.message;
        }

    });

mailForm.addEventListener("submit", async e => {

    e.preventDefault();

    const view = mailView;
    const button = mailForm.querySelector("button");
    button.disabled = true;
    mailStatus.textContent = "Sending...";

    try {

        await mailRequest("", {
            method: "POST",
            body: JSON.stringify(Object.fromEntries(new FormData(mailForm)))
        });

        if (view === mailView) await showFolder("sent");

    } catch (error) {
        mailStatus.textContent = error.message;
    } finally {
        button.disabled = false;
    }

});

// ==========================================
// 18. SETTINGS NAVIGATION
// ==========================================

const accountForm = document.querySelector(".account-form");
const accountAddress = document.querySelector(".account-address");
const accountStatus = document.querySelector(".account-status");

const accountRole = document.querySelector(".account-role");
const rolesPanel = document.querySelector(".roles-panel");

function roleBadge(element, role) {
    element.textContent = role;
    element.dataset.role = role;
}

// Lists everyone, with a role picker where the signed-in owner or admin may use it.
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
        select.setAttribute("aria-label", "Role for " + address);
        choices.forEach(choice => select.add(new Option(choice, choice)));
        select.value = role;

        select.addEventListener("change", async () => {
            select.disabled = true;
            try {
                const updated = await apiRequest("roles", "", {
                    method: "PATCH",
                    body: JSON.stringify({ bmail: address, role: select.value })
                });
                showMembers(updated, myRole);
                accountStatus.textContent = "Role saved.";
            } catch (error) {
                select.value = role;
                select.disabled = false;
                accountStatus.textContent = error.message;
            }
        });

        row.append(select);
        return row;
    });

    rolesPanel.querySelector(".roles-list").replaceChildren(...rows);
    rolesPanel.hidden = false;
}

async function showAccount() {

    accountStatus.textContent = "";

    rolesPanel.hidden = true;

    try {
        const account = await apiRequest("user-data");
        accountAddress.textContent = account.bmail;
        roleBadge(accountRole, account.role);

        if (account.role === "owner" || account.role === "admin") {
            showMembers(await apiRequest("roles"), account.role);
        }
    } catch (error) {
        accountStatus.textContent = error.message;
    }
}

accountForm.addEventListener("submit", async event => {

    event.preventDefault();

    const button = accountForm.querySelector("button");
    button.disabled = true;
    accountStatus.textContent = "Saving...";

    try {

        const account = await apiRequest("user-data", "", {
            method: "PATCH",
            body: JSON.stringify({ name: accountForm.elements.name.value })
        });

        accountAddress.textContent = account.bmail;
        bmail.querySelector(".bmail-address").textContent = account.bmail;
        accountForm.reset();
        await showAccount();
        accountStatus.textContent = "Address changed.";

    } catch (error) {
        accountStatus.textContent = error.message;
    } finally {
        button.disabled = false;
    }

});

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

    if (sectionName === "Account") showAccount();

    sections.forEach(name => {

        const section = document.querySelector(
            "." + name.toLowerCase() + "-section"
        );

        if (section) section.style.display = "none";

    });

    const selected = document.querySelector(
        "." + sectionName.toLowerCase() + "-section"
    );

    if (selected) {
        selected.style.display = "block";
    }

};

// ==========================================
// 19. START MENU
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
            ["Bmail", "bmail"]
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
// 20. WIFI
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
// PREFERENCES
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

let preferences = { ...defaultPreferences };

try {
    Object.assign(preferences, JSON.parse(localStorage.getItem(PREFERENCES_KEY)));
} catch (error) {
    console.error("Settings error:", error);
}

const preferenceInputs = document.querySelectorAll("[data-setting]");

// Shows the saved choices in Settings and applies them to the desktop.
function applyPreferences() {

    preferenceInputs.forEach(input => {
        const value = preferences[input.dataset.setting];
        if (input.type === "checkbox") input.checked = value;
        else input.value = value;
    });

    document.body.dataset.wallpaper = preferences.wallpaper;
    document.documentElement.classList.toggle("large-text", preferences.largeText);

}

preferenceInputs.forEach(input => {
    input.addEventListener("change", () => {
        preferences[input.dataset.setting] =
            input.type === "checkbox" ? input.checked : input.value;
        localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
        applyPreferences();
        updateClock();
    });
});

document.querySelector(".reset-settings-button")
    .addEventListener("click", () => {
        preferences = { ...defaultPreferences };
        localStorage.removeItem(PREFERENCES_KEY);
        applyPreferences();
        updateClock();
    });

document.querySelector(".clear-files-button")
    .addEventListener("click", () => {
        if (!confirm("Delete every file saved in this browser? This can't be undone.")) return;
        localStorage.removeItem(STORAGE_KEY);
        // Reload so File Explorer and the editor don't keep a deleted file open.
        location.reload();
    });

applyPreferences();

// ==========================================
// 21. CLOCK
// ==========================================

// Uses your original <p1> HTML element.
// No HTML changes required.

const clock = document.querySelector(".top-bar p1");

function updateClock() {

    if (!clock) return;

    const time = {
        hour: "numeric",
        minute: "2-digit",
        second: preferences.seconds ? "2-digit" : undefined,
        hourCycle: preferences.clock24 ? "h23" : "h12"
    };

    clock.textContent = preferences.showDate
        ? new Date().toLocaleString([], { dateStyle: "short" }) + ", "
            + new Date().toLocaleTimeString([], time)
        : new Date().toLocaleTimeString([], time);

}

updateClock();

setInterval(updateClock, 1000);

// ==========================================
// 22. LOGOUT
// ==========================================

document.querySelector(".logout-button")
    ?.addEventListener("click", async () => {

        if (preferences.confirmLogout && !confirm("Are you sure you want to log out?")) return;

        try {

            if (!auth) {
                throw new Error("Neon Auth is unavailable.");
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

            alert("Logout failed: " + error.message);

        }

    });

// ==========================================
// 23. INITIALIZE DESKTOP
// ==========================================

openSection("Documents");

openSection2("General");

console.log("BOS Desktop loaded successfully.");

});

