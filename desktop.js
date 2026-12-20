document.addEventListener("DOMContentLoaded", async () => {

    // ==========================================
    // NEON AUTH
    // ==========================================

    const { createAuthClient } = await import(
        "https://esm.sh/@neon/auth"
    );

    const auth = createAuthClient(
        "https://ep-green-truth-beefnfrj.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth"
    );

    // ==========================================
    // BOS DESKTOP
    // ==========================================

    // Your existing desktop.js code continues here.
    const button = document.querySelector(".file-explorer-button");
    // Settings buttons (toolbar + desktop icon)
document.querySelectorAll(".settings-button").forEach(button => {
    button.addEventListener("click", () => {
        openapp("settings");
    });
});

    button?.addEventListener("click", () => {
        openapp("file-explorer");
    });

    // ------------------------------------------
    // 2. OPEN APPLICATIONS
    // ------------------------------------------

    window.openapp = function(appName) {
        console.log(`Opening app: ${appName}`);

        const explorer = document.getElementById("file-explorer-app");
        const settings = document.getElementById("settings-app");

        if (appName === "file-explorer") {
            explorer.style.display = "block";
            settings.style.display = "none";
        }

        else if (appName === "settings") {
            settings.style.display = "flex";
            explorer.style.display = "none";
        }
    };

    // ------------------------------------------
    // 3. FILE EXPLORER WINDOW CONTROLS
    // ------------------------------------------

    const explorer = document.getElementById("file-explorer-app");

    document.querySelector(".close-file-explorer-button")
        ?.addEventListener("click", () => {
            explorer.style.display = "none";
        });

    document.querySelector(".minimize-file-explorer-button")
        ?.addEventListener("click", () => {
            explorer.style.display = "none";
        });

    
let maximized = false;
let previousWindowSize = {};

document.querySelector(".maximize-file-explorer-button")
    ?.addEventListener("click", () => {

        const explorer = document.getElementById("file-explorer-app");
        const maximizeButton = document.querySelector(
            ".maximize-file-explorer-button"
        );

        if (!maximized) {

            // Save original window position and size
            const rect = explorer.getBoundingClientRect();

            previousWindowSize = {
                top: rect.top,
                left: rect.left,
                width: rect.width,
                height: rect.height
            };

            // Enter fullscreen
            explorer.style.position = "fixed";
            explorer.style.top = "44px";
            explorer.style.left = "0";
            explorer.style.width = "100vw";
            explorer.style.height = "calc(100vh - 44px)";
            explorer.style.borderRadius = "0";

            maximizeButton.textContent = "Restore";
            maximized = true;

        } else {

            // Restore original window size
            explorer.style.position = "absolute";
            explorer.style.top = previousWindowSize.top + "px";
            explorer.style.left = previousWindowSize.left + "px";
            explorer.style.width = previousWindowSize.width + "px";
            explorer.style.height = previousWindowSize.height + "px";
            explorer.style.borderRadius = "10px";

            maximizeButton.textContent = "Maximize";
            maximized = false;
        }
    });


    // ------------------------------------------
    // 4. LOCAL STORAGE
    // ------------------------------------------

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
            return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
        } catch {
            return {};
        }
    }

    function saveFiles(files) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(files));
    }

    function initializeStorage() {
        const files = getFiles();

        folders.forEach(folder => {
            if (!Array.isArray(files[folder])) {
                files[folder] = [];
            }
        });

        saveFiles(files);
    }

    initializeStorage();

    // ------------------------------------------
    // 5. FILE STORAGE API
    // ------------------------------------------

    window.BOSStorage = {

        getFiles,

        getFolder(folder) {
            return getFiles()[folder] || [];
        },

        addFile(folder, name, content = "") {
            const files = getFiles();

            if (!folders.includes(folder)) {
                throw new Error("Invalid folder.");
            }

            const file = {
                id: crypto.randomUUID(),
                name: name,
                content: content,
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

            if (!files[folder]) return;

            const file = files[folder].find(
                file => file.id === id
            );

            if (file) {
                file.content = content;
                file.modified = new Date().toISOString();
                saveFiles(files);
            }
        }
    };

    // ------------------------------------------
    // 6. FILE EXPLORER SECTIONS
    // ------------------------------------------

    window.openSection = function(sectionName) {

        console.log(`Opening section: ${sectionName}`);

        if (!folders.includes(sectionName)) {
            console.log(`Section not found: ${sectionName}`);
            return;
        }

        folders.forEach(folder => {
            const section = document.querySelector(
                `.${folder.toLowerCase()}-section`
            );

            if (section) {
                section.style.display = "none";
            }
        });

        const selectedSection = document.querySelector(
            `.${sectionName.toLowerCase()}-section`
        );

        if (selectedSection) {
            selectedSection.style.display = "block";
            renderFiles(sectionName, selectedSection);
        }
    };

    
    // ------------------------------------------
    // 7. DISPLAY LOCAL FILES
    // ------------------------------------------

    function renderFiles(folder, container) {

        const files = BOSStorage.getFolder(folder);

        let fileList = container.querySelector(".bos-file-list");

        if (!fileList) {
            fileList = document.createElement("div");
            fileList.className = "bos-file-list";
            container.appendChild(fileList);
        }

        fileList.replaceChildren();

        if (files.length === 0) {
            const emptyMessage = document.createElement("p");
            emptyMessage.textContent = "This folder is empty.";

            fileList.appendChild(emptyMessage);
            return;
        }

        files.forEach(file => {

            const fileItem = document.createElement("div");
            fileItem.className = "bos-file-item";

            const fileName = document.createElement("span");
            fileName.textContent = "📄 " + file.name;

            const deleteButton = document.createElement("button");
            deleteButton.textContent = "Delete";

            deleteButton.addEventListener("click", () => {

                if (confirm(`Delete ${file.name}?`)) {
                    BOSStorage.deleteFile(folder, file.id);
                    renderFiles(folder, container);
                }

            });

            fileItem.append(fileName, deleteButton);
            fileList.appendChild(fileItem);

        });
    }

    // ------------------------------------------
    // 8. MENU BUTTON
    // ------------------------------------------

    document.querySelector(".menu-button")
        ?.addEventListener("click", () => {

            let menu = document.querySelector(".bos-start-menu");

            if (menu) {
                menu.remove();
                return;
            }

            menu = document.createElement("div");
            menu.className = "bos-start-menu";

            const explorerOption = document.createElement("button");
            explorerOption.textContent = "File Explorer";

            explorerOption.addEventListener("click", () => {
                openapp("file-explorer");
                menu.remove();
            });

            const settingsOption = document.createElement("button");
            settingsOption.textContent = "Settings";

            settingsOption.addEventListener("click", () => {
                openapp("settings");
                menu.remove();
            });

            menu.append(explorerOption, settingsOption);

            document.body.appendChild(menu);
        });

    // ------------------------------------------
    // 9. WIFI BUTTON
    // ------------------------------------------

    const wifiButton = document.querySelector(".wifi-button");

    let wifiEnabled = localStorage.getItem("bos_wifi") !== "false";

    function updateWifi() {
        if (!wifiButton) return;

        wifiButton.textContent = wifiEnabled ? "Wifi: On" : "Wifi: Off";

        localStorage.setItem("bos_wifi", String(wifiEnabled));
    }

    updateWifi();

    wifiButton?.addEventListener("click", () => {
        wifiEnabled = !wifiEnabled;
        updateWifi();
    });

    // ------------------------------------------
    // 10. LOGOUT BUTTON
    // ------------------------------------------

    // ==========================================
// LOGOUT
// ==========================================

document.querySelector(".logout-button")
    ?.addEventListener("click", async () => {

        if (!confirm("Are you sure you want to log out?")) return;

        try {
            // Sign out of Neon Auth
            const { error } = await auth.signOut();

            if (error) {
                throw error;
            }

            // Delete BOS cookies
            Cookies.remove("issignedin", { path: "/" });
            Cookies.remove("useremail", { path: "/" });

            // Clear BOS login data
            localStorage.removeItem("data");

            // Return to login
            window.location.replace("login.html");

        } catch (err) {
            console.error("Logout failed:", err);
            alert("Logout failed: " + err.message);
        }
    });
    
    
// ==========================================
// DRAG FILE EXPLORER WINDOW
// ==========================================

const explorerWindow = document.getElementById("file-explorer-app");
const explorerTitle = document.querySelector(".file-explorer-title");

let dragging = false;
let dragOffsetX = 0;
let dragOffsetY = 0;

explorerTitle.addEventListener("pointerdown", (e) => {

    // Don't drag when clicking window controls
    if (e.target.closest("button")) return;

    if (explorerWindow.style.position === "fixed" &&
        explorerWindow.style.width === "100vw") return;

    dragging = true;

    const rect = explorerWindow.getBoundingClientRect();

    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;

    explorerTitle.setPointerCapture(e.pointerId);

});

explorerTitle.addEventListener("pointermove", (e) => {

    if (!dragging) return;

    let x = e.clientX - dragOffsetX;
    let y = e.clientY - dragOffsetY;

    // Keep window inside desktop
    x = Math.max(0, Math.min(x, window.innerWidth - explorerWindow.offsetWidth));
    y = Math.max(44, Math.min(y, window.innerHeight - 80));

    explorerWindow.style.left = x + "px";
    explorerWindow.style.top = y + "px";

});

explorerTitle.addEventListener("pointerup", () => {
    dragging = false;
});

explorerTitle.addEventListener("pointercancel", () => {
    dragging = false;
});


    console.log("BOS Desktop loaded successfully.");

    
// ==========================================
// SETTINGS APPLICATION
// ==========================================

const settingsWindow = document.getElementById("settings-app");
const settingsTitle = document.querySelector(".settings-title");

let settingsMaximized = false;
let settingsPreviousSize = {};

// Open Settings
function openSettings() {
    openapp("settings");
}

// Settings navigation
window.openSection2 = function(sectionName) {

    const sections = [
        "General",
        "Account",
        "Appearance",
        "Privacy",
        "Advanced",
        "About"
    ];

    if (!sections.includes(sectionName)) return;

    sections.forEach(name => {
        const section = document.querySelector(
            "." + name.toLowerCase() + "-section"
        );

        if (section) section.style.display = "none";
    });

    const selected = document.querySelector(
        "." + sectionName.toLowerCase() + "-section"
    );

    if (selected) selected.style.display = "block";
};

// Close Settings
document.querySelector(".close-settings-button")
    ?.addEventListener("click", () => {
        settingsWindow.style.display = "none";
    });

// Minimize Settings
document.querySelector(".minimize-settings-button")
    ?.addEventListener("click", () => {
        settingsWindow.style.display = "none";
    });

// Maximize and Restore Settings
document.querySelector(".maximize-settings-button")
    ?.addEventListener("click", () => {

        const button = document.querySelector(
            ".maximize-settings-button"
        );

        if (!settingsMaximized) {

            const rect = settingsWindow.getBoundingClientRect();

            settingsPreviousSize = {
                top: rect.top,
                left: rect.left,
                width: rect.width,
                height: rect.height
            };

            settingsWindow.style.position = "fixed";
            settingsWindow.style.top = "44px";
            settingsWindow.style.left = "0";
            settingsWindow.style.width = "100vw";
            settingsWindow.style.height = "calc(100vh - 44px)";
            settingsWindow.style.borderRadius = "0";

            button.textContent = "Restore";
            settingsMaximized = true;

        } else {

            settingsWindow.style.position = "absolute";
            settingsWindow.style.top = settingsPreviousSize.top + "px";
            settingsWindow.style.left = settingsPreviousSize.left + "px";
            settingsWindow.style.width = settingsPreviousSize.width + "px";
            settingsWindow.style.height = settingsPreviousSize.height + "px";
            settingsWindow.style.borderRadius = "10px";

            button.textContent = "Maximize";
            settingsMaximized = false;
        }
    });

// ==========================================
// DRAG SETTINGS WINDOW
// ==========================================

let settingsDragging = false;
let settingsOffsetX = 0;
let settingsOffsetY = 0;

settingsTitle?.addEventListener("pointerdown", (e) => {

    if (e.target.closest("button")) return;
    if (settingsMaximized) return;

    settingsDragging = true;

    const rect = settingsWindow.getBoundingClientRect();

    settingsOffsetX = e.clientX - rect.left;
    settingsOffsetY = e.clientY - rect.top;

    settingsTitle.setPointerCapture(e.pointerId);
});

settingsTitle?.addEventListener("pointermove", (e) => {

    if (!settingsDragging) return;

    let x = e.clientX - settingsOffsetX;
    let y = e.clientY - settingsOffsetY;

    x = Math.max(
        0,
        Math.min(x, window.innerWidth - settingsWindow.offsetWidth)
    );

    y = Math.max(
        44,
        Math.min(y, window.innerHeight - 80)
    );

    settingsWindow.style.left = x + "px";
    settingsWindow.style.top = y + "px";
});

settingsTitle?.addEventListener("pointerup", () => {
    settingsDragging = false;
});

settingsTitle?.addEventListener("pointercancel", () => {
    settingsDragging = false;
});


});
