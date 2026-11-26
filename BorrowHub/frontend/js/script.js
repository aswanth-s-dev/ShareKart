// Address of your FastAPI backend (change this when you deploy)
const API_URL = "http://127.0.0.1:8000";


/* =========================
   1. HELPERS
========================= */

// Draw Lucide icons (safe even if the icon library failed to load)
function renderIcons() {
    if (window.lucide) {
        lucide.createIcons();
    }
}

// Escape text before putting it inside HTML (prevents injected code)
function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (char) {
        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[char];
    });
}

function showMessage(element, text, type) {
    element.textContent = text;
    element.className = "form-message" + (type ? " " + type : "");
}

renderIcons();


/* =========================
   2. PASSWORD VISIBILITY
   Works for every .password-toggle button on any page
========================= */

document.querySelectorAll(".password-toggle").forEach(function (button) {

    button.addEventListener("click", function () {

        const input = button.parentElement.querySelector("input");

        const isHidden = input.type === "password";

        input.type = isHidden ? "text" : "password";

        button.innerHTML = isHidden
            ? '<i data-lucide="eye-off"></i>'
            : '<i data-lucide="eye"></i>';

        button.setAttribute(
            "aria-label",
            isHidden ? "Hide password" : "Show password"
        );

        // Re-render the changed icon
        renderIcons();
    });

});


/* =========================
   AUTH: who is logged in?
========================= */

function getToken() {
    return localStorage.getItem("token");
}

// Pages that need a login
const protectedPages = ["index.html", "communities.html", "messages.html"];
const currentPage = window.location.pathname.split("/").pop() || "index.html";

if (protectedPages.includes(currentPage) && !getToken()) {
    window.location.href = "login.html";
}

// Ask the backend who the token belongs to
async function loadCurrentUser() {
    const token = getToken();
    if (!token) { return null; }

    try {
        const response = await fetch(API_URL + "/me", {
            headers: { Authorization: "Bearer " + token }
        });

        // Token expired or invalid: log out
        if (response.status === 401) {
            localStorage.removeItem("token");
            window.location.href = "login.html";
            return null;
        }

        return response.ok ? await response.json() : null;
    } catch (error) {
        return null;
    }
}

if (protectedPages.includes(currentPage)) {

    // Show the first letter of the user's name in the top-right circle
    const avatar = document.querySelector(".topbar .avatar-lg");

    loadCurrentUser().then(function (user) {
        if (user && avatar) {
            avatar.textContent = user.name.charAt(0).toUpperCase();
            avatar.title = user.name;
            document.getElementById("menuName").textContent = user.name;
            document.getElementById("menuEmail").textContent = user.email;
        }
    });

    // Sign out: delete the token
    document.querySelectorAll('a[href="login.html"]').forEach(function (link) {
        link.addEventListener("click", function () {
            localStorage.removeItem("token");
        });
    });

    const menuButton = document.getElementById("userMenuButton");
    const menuPanel = document.getElementById("userMenuPanel");

    if (menuButton && menuPanel) {

        menuButton.addEventListener("click", function (event) {
            event.stopPropagation();
            const willOpen = menuPanel.hidden;
            menuPanel.hidden = !willOpen;
            menuButton.setAttribute("aria-expanded", String(willOpen));
        });

        // Clicking anywhere else closes the menu
        document.addEventListener("click", function () {
            menuPanel.hidden = true;
            menuButton.setAttribute("aria-expanded", "false");
        });
    }
}


/* =========================
   3. LOGIN FORM (login.html)
========================= */

const loginForm = document.getElementById("loginForm");

if (loginForm) {

    const message = document.getElementById("formMessage");

    loginForm.addEventListener("submit", async function (event) {

        // Prevent page refresh
        event.preventDefault();

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;

        if (!email || !password) {
            showMessage(message, "Please fill in all fields.", "error");
            return;
        }

        // Send the email and password to the backend
        try {
            const response = await fetch(API_URL + "/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: email, password: password })
            });

            const data = await response.json();

            if (response.ok) {
                // Keep the token so other pages can prove who you are
                localStorage.setItem("token", data.access_token);
                window.location.href = "index.html";
            } else {
                const text = typeof data.detail === "string"
                    ? data.detail
                    : "Please check your details and try again.";
                showMessage(message, text, "error");
            }
        } catch (error) {
            showMessage(message, "Cannot reach the server. Is the backend running?", "error");
        }
    });
}


/* =========================
   4. REGISTER FORM (register.html)
========================= */

const registerForm = document.getElementById("registerForm");

if (registerForm) {

    const message = document.getElementById("formMessage");

    registerForm.addEventListener("submit", async function (event) {

        event.preventDefault();

        const name = document.getElementById("fullName").value.trim();
        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const confirm = document.getElementById("confirmPassword").value;

        if (!name || !email || !password || !confirm) {
            showMessage(message, "Please fill in all fields.", "error");
            return;
        }

        if (!email.includes("@") || !email.includes(".")) {
            showMessage(message, "Please enter a valid email address.", "error");
            return;
        }

        if (password.length < 8) {
            showMessage(message, "Password must be at least 8 characters.", "error");
            return;
        }

        if (password !== confirm) {
            showMessage(message, "Passwords do not match.", "error");
            return;
        }

        // Send the new account details to the backend
        try {
            const response = await fetch(API_URL + "/auth/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: name, email: email, password: password })
            });

            if (response.ok) {
                showMessage(message, "Account created. Redirecting to sign in...", "success");
                setTimeout(function () { window.location.href = "login.html"; }, 1000);
            } else {
                const data = await response.json();
                const text = typeof data.detail === "string"
                    ? data.detail
                    : "Please check your details and try again.";
                showMessage(message, text, "error");
            }
        } catch (error) {
            showMessage(message, "Cannot reach the server. Is the backend running?", "error");
        }
    });
}


/* =========================
   5. HOME FEED (index.html)
   Home shows PUBLIC OFFERS only (lend, rent, giveaway).
   Requests live inside communities.
========================= */

const feed = document.getElementById("feed");

if (feed) {

    // SAMPLE DATA. Later, replace this list with data fetched from
    // your FastAPI backend, e.g. fetch("/api/posts?public=true")
    const posts = [
        { type: "lend", icon: "camera", title: "Canon DSLR camera with 2 lenses",
          desc: "Great for events and projects. Available on weekdays.",
          user: "Sarah J.", time: "2h ago", where: "XYZ College" },
        { type: "rent", icon: "bike", title: "City bicycle with lock",
          desc: "Good condition, helmet included. Pick-up near the main gate.",
          user: "Nisha T.", time: "3h ago", where: "Public", price: "\u20B950/day" },
        { type: "giveaway", icon: "book-open", title: "First-year engineering textbooks",
          desc: "Four textbooks in good condition. First come, first served.",
          user: "Meera P.", time: "5h ago", where: "XYZ College" },
        { type: "lend", icon: "ruler", title: "Drafter and set squares",
          desc: "Full drawing set, handy for the engineering graphics course.",
          user: "Rahul K.", time: "6h ago", where: "XYZ College" },
        { type: "rent", icon: "presentation", title: "Portable projector",
          desc: "HDMI cable included. Ideal for movie nights and presentations.",
          user: "Alex R.", time: "Yesterday", where: "Public", price: "\u20B9150/day" },
        { type: "lend", icon: "hammer", title: "Power drill and tool set",
          desc: "Complete set with bits. Please return within a week.",
          user: "David M.", time: "Yesterday", where: "Public" },
        { type: "giveaway", icon: "lamp", title: "Study lamp and desk organiser",
          desc: "Moving out and no longer need these. Pick-up from Block B.",
          user: "Arun S.", time: "2 days ago", where: "Block B hostel" },
        { type: "rent", icon: "calculator", title: "Scientific calculator",
          desc: "Allowed in most exams. Rent for the exam week.",
          user: "Priya N.", time: "2 days ago", where: "XYZ College", price: "\u20B910/day" }
    ];

    const typeInfo = {
        lend:     { label: "Lend",     action: "Request to borrow" },
        rent:     { label: "Rent",     action: "Request to rent"   },
        giveaway: { label: "Giveaway", action: "Claim"             }
    };

    const searchInput = document.getElementById("searchInput");
    const resultCount = document.getElementById("resultCount");
    const emptyState = document.getElementById("emptyState");
    const filterButtons = document.querySelectorAll(".filter");

    let activeType = "all";
    let searchText = "";

    function getInitials(name) {
        return name
            .split(" ")
            .map(function (part) { return part.charAt(0); })
            .join("")
            .slice(0, 2)
            .toUpperCase();
    }

    function buildCard(post) {

        const info = typeInfo[post.type];

        const priceTag = post.price
            ? '<span class="price">' + escapeHtml(post.price) + '</span>'
            : "";

        return (
            '<article class="post-card type-' + post.type + '">' +
                '<div class="post-thumb">' +
                    '<i data-lucide="' + escapeHtml(post.icon) + '"></i>' +
                    '<span class="badge">' + info.label + '</span>' +
                    priceTag +
                '</div>' +
                '<div class="post-body">' +
                    '<h3>' + escapeHtml(post.title) + '</h3>' +
                    '<p class="post-where"><i data-lucide="map-pin"></i>' + escapeHtml(post.where) + '</p>' +
                    '<p class="post-desc">' + escapeHtml(post.desc) + '</p>' +
                    '<div class="post-meta">' +
                        '<span class="avatar">' + escapeHtml(getInitials(post.user)) + '</span>' +
                        '<span>' + escapeHtml(post.user) + '</span>' +
                        '<span>&middot;</span>' +
                        '<span>' + escapeHtml(post.time) + '</span>' +
                    '</div>' +
                    '<button type="button" class="card-action">' + info.action + '</button>' +
                '</div>' +
            '</article>'
        );
    }

    function renderFeed() {

        const query = searchText.trim().toLowerCase();

        const visible = posts.filter(function (post) {

            const matchesType = activeType === "all" || post.type === activeType;

            const matchesSearch =
                query === "" ||
                post.title.toLowerCase().includes(query) ||
                post.desc.toLowerCase().includes(query) ||
                post.user.toLowerCase().includes(query);

            return matchesType && matchesSearch;
        });

        feed.innerHTML = visible.map(buildCard).join("");

        emptyState.hidden = visible.length !== 0;

        resultCount.textContent =
            visible.length + (visible.length === 1 ? " item" : " items");

        renderIcons();
    }

    filterButtons.forEach(function (button) {

        button.addEventListener("click", function () {

            activeType = button.dataset.filter;

            filterButtons.forEach(function (other) {
                const isActive = other === button;
                other.classList.toggle("active", isActive);
                other.setAttribute("aria-pressed", String(isActive));
            });

            renderFeed();
        });
    });

    searchInput.addEventListener("input", function () {
        searchText = searchInput.value;
        renderFeed();
    });

    renderFeed();
}


/* =========================
   6. COMMUNITIES PAGE (communities.html)
========================= */

const communityApp = document.getElementById("communityApp");

if (communityApp) {

    // SAMPLE DATA. Later this comes from FastAPI (communities, memberships, posts).
    // join: "open" = anyone can join, "approval" = the admin must approve.
    // status: "member" | "pending" | "none"      role: "admin" | "member" | ""
    const communities = [
        { id: "xyz", name: "XYZ College", type: "College", members: 1240, join: "approval",
          status: "member", role: "member",
          desc: "Students and staff of XYZ College. Share books, lab gear and project help." },
        { id: "blockb", name: "Block B Hostel", type: "Hostel", members: 186, join: "open",
          status: "member", role: "admin",
          desc: "Residents of Block B. Lend chargers, kettles, bikes and more." },
        { id: "ecec", name: "Electronics Club", type: "Club", members: 92, join: "open",
          status: "none", role: "",
          desc: "Components, tools and project help for electronics makers." },
        { id: "civil", name: "Civil Engineering Dept", type: "Department", members: 310, join: "approval",
          status: "none", role: "",
          desc: "Drafters, survey tools and study material for civil engineering students." },
        { id: "hill", name: "Hillview Residency", type: "Neighborhood", members: 74, join: "approval",
          status: "pending", role: "",
          desc: "Neighbors sharing tools, kitchen gear and event equipment." }
    ];

    // Sample posts shown inside every community (replace with real data later)
    const sampleOffers = [
        { type: "lend", icon: "camera", title: "Canon DSLR camera with 2 lenses",
          desc: "Great for events and projects. Available on weekdays.",
          user: "Sarah J.", time: "2h ago" },
        { type: "rent", icon: "presentation", title: "Portable projector",
          desc: "HDMI cable included. Ideal for movie nights and presentations.",
          user: "Alex R.", time: "Yesterday", price: "\u20B9150/day" },
        { type: "giveaway", icon: "book-open", title: "First-year engineering textbooks",
          desc: "Four textbooks in good condition. First come, first served.",
          user: "Meera P.", time: "2 days ago" }
    ];

    const sampleRequests = [
        { title: "Need a drafter for Friday", desc: "Engineering graphics submission on Friday morning.",
          user: "Rahul K.", time: "1h ago" },
        { title: "Looking for a soldering iron", desc: "Just for one evening to finish a mini project.",
          user: "Priya N.", time: "4h ago" },
        { title: "Anyone has a bicycle pump?", desc: "Flat tyre and the shop is closed today.",
          user: "Arun S.", time: "Yesterday" }
    ];

    // Sample people waiting for the admin to approve them
    let pendingMembers = [
        { name: "Ravi T.", note: "Mechanical, year 2" },
        { name: "Anita S.", note: "Civil, year 1" }
    ];

    const typeInfo = {
        lend:     { label: "Lend",     action: "Request to borrow" },
        rent:     { label: "Rent",     action: "Request to rent"   },
        giveaway: { label: "Giveaway", action: "Claim"             }
    };

    const listView = document.getElementById("communityList");
    const detailView = document.getElementById("communityDetail");
    const grid = document.getElementById("communityGrid");
    const emptyState = document.getElementById("communityEmpty");
    const resultCount = document.getElementById("resultCount");
    const searchInput = document.getElementById("searchInput");
    const tabButtons = document.querySelectorAll("[data-ctab]");

    let tab = "mine";
    let query = "";
    let openId = null;
    let detailTab = "offers";

    function findCommunity(id) {
        return communities.find(function (c) { return c.id === id; });
    }

    function initials(name) {
        return name
            .split(" ")
            .map(function (part) { return part.charAt(0); })
            .join("")
            .slice(0, 2)
            .toUpperCase();
    }

    function setActiveTab(newTab) {
        tab = newTab;
        tabButtons.forEach(function (button) {
            const isActive = button.dataset.ctab === tab;
            button.classList.toggle("active", isActive);
            button.setAttribute("aria-pressed", String(isActive));
        });
    }

    /* ----- list view ----- */

    function actionButton(c) {
        if (c.status === "member") {
            return '<button type="button" class="card-action" data-act="open" data-id="' + c.id + '">Open</button>';
        }
        if (c.status === "pending") {
            return '<button type="button" class="card-action" disabled>Request pending</button>';
        }
        return c.join === "open"
            ? '<button type="button" class="card-action" data-act="join" data-id="' + c.id + '">Join</button>'
            : '<button type="button" class="card-action" data-act="request" data-id="' + c.id + '">Request to join</button>';
    }

    function renderList() {

        const q = query.trim().toLowerCase();

        // While searching, look through every community
        const items = communities.filter(function (c) {

            const inTab = q !== "" || (tab === "mine" ? c.status === "member" : c.status !== "member");

            const matches =
                q === "" ||
                c.name.toLowerCase().includes(q) ||
                c.type.toLowerCase().includes(q) ||
                c.desc.toLowerCase().includes(q);

            return inTab && matches;
        });

        grid.innerHTML = items.map(function (c) {
            return (
                '<article class="community-card">' +
                    '<div class="c-top">' +
                        '<span class="c-logo">' + escapeHtml(initials(c.name)) + '</span>' +
                        '<div>' +
                            '<h3>' + escapeHtml(c.name) +
                                (c.role === "admin" ? '<span class="role-badge">Admin</span>' : '') +
                            '</h3>' +
                            '<p class="c-meta">' + escapeHtml(c.type) + ' &middot; ' +
                                c.members.toLocaleString() + ' members</p>' +
                        '</div>' +
                    '</div>' +
                    '<p class="c-desc">' + escapeHtml(c.desc) + '</p>' +
                    actionButton(c) +
                '</article>'
            );
        }).join("");

        emptyState.hidden = items.length !== 0;
        resultCount.textContent = items.length + (items.length === 1 ? " community" : " communities");

        renderIcons();
    }

    function showList() {
        openId = null;
        detailView.hidden = true;
        listView.hidden = false;
        renderList();
    }

    /* ----- one community ----- */

    function offerCard(post) {

        const info = typeInfo[post.type];

        return (
            '<article class="post-card type-' + post.type + '">' +
                '<div class="post-thumb">' +
                    '<i data-lucide="' + escapeHtml(post.icon) + '"></i>' +
                    '<span class="badge">' + info.label + '</span>' +
                    (post.price ? '<span class="price">' + escapeHtml(post.price) + '</span>' : '') +
                '</div>' +
                '<div class="post-body">' +
                    '<h3>' + escapeHtml(post.title) + '</h3>' +
                    '<p class="post-desc">' + escapeHtml(post.desc) + '</p>' +
                    '<div class="post-meta">' +
                        '<span class="avatar">' + escapeHtml(initials(post.user)) + '</span>' +
                        '<span>' + escapeHtml(post.user) + '</span>' +
                        '<span>&middot;</span><span>' + escapeHtml(post.time) + '</span>' +
                    '</div>' +
                    '<button type="button" class="card-action">' + info.action + '</button>' +
                '</div>' +
            '</article>'
        );
    }

    function requestCard(post) {
        return (
            '<article class="post-card type-request">' +
                '<div class="post-thumb">' +
                    '<i data-lucide="hand-helping"></i>' +
                    '<span class="badge">Request</span>' +
                '</div>' +
                '<div class="post-body">' +
                    '<h3>' + escapeHtml(post.title) + '</h3>' +
                    '<p class="post-desc">' + escapeHtml(post.desc) + '</p>' +
                    '<div class="post-meta">' +
                        '<span class="avatar">' + escapeHtml(initials(post.user)) + '</span>' +
                        '<span>' + escapeHtml(post.user) + '</span>' +
                        '<span>&middot;</span><span>' + escapeHtml(post.time) + '</span>' +
                    '</div>' +
                    '<button type="button" class="card-action">Offer help</button>' +
                '</div>' +
            '</article>'
        );
    }

    function adminPanel() {

        const rows = pendingMembers.map(function (person, index) {
            return (
                '<div class="member-row">' +
                    '<span class="avatar avatar-lg">' + escapeHtml(initials(person.name)) + '</span>' +
                    '<div class="grow"><strong>' + escapeHtml(person.name) + '</strong><br>' +
                        '<span class="note">' + escapeHtml(person.note) + '</span></div>' +
                    '<button type="button" class="mini-btn primary" data-act="approve" data-i="' + index + '">Approve</button>' +
                    '<button type="button" class="mini-btn" data-act="decline" data-i="' + index + '">Decline</button>' +
                '</div>'
            );
        }).join("");

        return (
            '<section class="admin-panel">' +
                '<h2>Admin: join requests (' + pendingMembers.length + ')</h2>' +
                (rows || '<p class="note">No one is waiting for approval.</p>') +
            '</section>'
        );
    }

    function renderDetail() {

        const c = findCommunity(openId);
        const isAdmin = c.role === "admin";

        const feedHtml = detailTab === "offers"
            ? sampleOffers.map(offerCard).join("")
            : sampleRequests.map(requestCard).join("");

        detailView.innerHTML =
            '<button type="button" class="back-link" data-act="back">' +
                '<i data-lucide="arrow-left"></i> Communities</button>' +

            '<div class="detail-head">' +
                '<span class="c-logo c-logo-lg">' + escapeHtml(initials(c.name)) + '</span>' +
                '<div class="grow">' +
                    '<h1>' + escapeHtml(c.name) +
                        (isAdmin ? '<span class="role-badge">Admin</span>' : '') + '</h1>' +
                    '<p class="c-meta">' + escapeHtml(c.type) + ' &middot; ' +
                        c.members.toLocaleString() + ' members</p>' +
                    '<p class="detail-desc">' + escapeHtml(c.desc) + '</p>' +
                '</div>' +
                (isAdmin ? '' : '<button type="button" class="mini-btn" data-act="leave">Leave</button>') +
            '</div>' +

            (isAdmin ? adminPanel() : '') +

            '<div class="tabs">' +
                '<button type="button" class="tab' + (detailTab === "offers" ? ' active' : '') + '" data-dtab="offers">Offers</button>' +
                '<button type="button" class="tab' + (detailTab === "requests" ? ' active' : '') + '" data-dtab="requests">Requests</button>' +
                // TODO: link these to post.html once that page exists
                '<a class="post-button" href="#"><i data-lucide="plus"></i><span>' +
                    (detailTab === "offers" ? 'New offer' : 'New request') + '</span></a>' +
            '</div>' +

            '<section class="feed" aria-label="Community posts">' + feedHtml + '</section>';

        renderIcons();
    }

    function showDetail(id) {
        openId = id;
        detailTab = "offers";
        listView.hidden = true;
        detailView.hidden = false;
        renderDetail();
        window.scrollTo(0, 0);
    }

    /* ----- events ----- */

    grid.addEventListener("click", function (event) {

        const button = event.target.closest("button[data-act]");
        if (!button) { return; }

        const c = findCommunity(button.dataset.id);

        if (button.dataset.act === "open") {
            showDetail(c.id);
        }

        if (button.dataset.act === "join") {
            c.status = "member";
            c.role = "member";
            c.members += 1;
            showDetail(c.id);
        }

        if (button.dataset.act === "request") {
            c.status = "pending";
            renderList();
        }
    });

    detailView.addEventListener("click", function (event) {

        const tabButton = event.target.closest("[data-dtab]");
        if (tabButton) {
            detailTab = tabButton.dataset.dtab;
            renderDetail();
            return;
        }

        const button = event.target.closest("button[data-act]");
        if (!button) { return; }

        const c = findCommunity(openId);
        const act = button.dataset.act;

        if (act === "back") {
            showList();
        }

        if (act === "leave") {
            c.status = "none";
            c.role = "";
            c.members -= 1;
            setActiveTab("discover");
            showList();
        }

        if (act === "approve" || act === "decline") {
            if (act === "approve") { c.members += 1; }
            pendingMembers.splice(Number(button.dataset.i), 1);
            renderDetail();
        }
    });

    tabButtons.forEach(function (button) {
        button.addEventListener("click", function () {
            setActiveTab(button.dataset.ctab);
            showList();
        });
    });

    searchInput.addEventListener("input", function () {
        query = searchInput.value;
        if (openId !== null) { showList(); } else { renderList(); }
    });

    renderList();
}


/* =========================
   7. MESSAGES PAGE (messages.html)
========================= */

const chatApp = document.getElementById("chatApp");

if (chatApp) {

    // SAMPLE DATA. Later this comes from FastAPI (messages + borrow requests).
    // owner: true = I own the item, so I can approve or decline the request.
    const conversations = [
        { id: 1, name: "Alex R.", about: "Canon DSLR camera", status: "pending", owner: true, unread: 2,
          messages: [
              { from: "them", text: "Hi! Is the camera still available this Saturday?", time: "10:42" },
              { from: "them", text: "I can return it by Sunday evening.", time: "10:43" }
          ] },
        { id: 2, name: "Meera P.", about: "First-year engineering textbooks", status: "approved", owner: false, unread: 0,
          messages: [
              { from: "me", text: "Hi, can I claim the textbooks?", time: "Yesterday" },
              { from: "them", text: "Yes! You can pick them up from the library at 4 pm.", time: "Yesterday" }
          ] },
        { id: 3, name: "David M.", about: "Power drill and tool set", status: "returned", owner: false, unread: 0,
          messages: [
              { from: "me", text: "Returned the drill. Thanks a lot!", time: "Mon" },
              { from: "them", text: "Great, glad it helped.", time: "Mon" }
          ] },
        { id: 4, name: "Nisha T.", about: "City bicycle with lock", status: "pending", owner: false, unread: 1,
          messages: [
              { from: "me", text: "Hello! Could I rent the bicycle this weekend?", time: "09:15" },
              { from: "them", text: "Sure, let me check and get back to you.", time: "09:30" }
          ] }
    ];

    const statusText = {
        pending: "Pending approval",
        approved: "Approved",
        returned: "Returned",
        declined: "Declined"
    };

    const list = document.getElementById("conversations");
    const noConversations = document.getElementById("noConversations");
    const searchInput = document.getElementById("searchInput");
    const threadEmpty = document.getElementById("threadEmpty");
    const threadBody = document.getElementById("threadBody");
    const threadAvatar = document.getElementById("threadAvatar");
    const threadName = document.getElementById("threadName");
    const threadAbout = document.getElementById("threadAbout");
    const threadContext = document.getElementById("threadContext");
    const threadMessages = document.getElementById("threadMessages");
    const chatForm = document.getElementById("chatForm");
    const chatInput = document.getElementById("chatInput");
    const chatBack = document.getElementById("chatBack");

    let activeId = null;
    let query = "";

    function initials(name) {
        return name
            .split(" ")
            .map(function (part) { return part.charAt(0); })
            .join("")
            .slice(0, 2)
            .toUpperCase();
    }

    function findConversation(id) {
        return conversations.find(function (c) { return c.id === id; });
    }

    function renderConversations() {

        const q = query.trim().toLowerCase();

        const items = conversations.filter(function (c) {
            return q === "" ||
                c.name.toLowerCase().includes(q) ||
                c.about.toLowerCase().includes(q);
        });

        list.innerHTML = items.map(function (c) {

            const last = c.messages[c.messages.length - 1];

            return (
                '<button type="button" class="conv' + (c.id === activeId ? ' active' : '') + '" data-id="' + c.id + '">' +
                    '<span class="avatar">' + escapeHtml(initials(c.name)) + '</span>' +
                    '<span class="conv-main">' +
                        '<span class="conv-top"><strong>' + escapeHtml(c.name) + '</strong>' +
                            '<span>' + escapeHtml(last.time) + '</span></span>' +
                        '<span class="conv-about">' + escapeHtml(c.about) + '</span>' +
                        '<span class="conv-last" style="display:block">' +
                            (last.from === "me" ? 'You: ' : '') + escapeHtml(last.text) + '</span>' +
                    '</span>' +
                    (c.unread > 0 ? '<span class="unread">' + c.unread + '</span>' : '') +
                '</button>'
            );
        }).join("");

        noConversations.hidden = items.length !== 0;
    }

    function renderThread() {

        const c = findConversation(activeId);

        threadEmpty.hidden = true;
        threadBody.hidden = false;

        threadAvatar.textContent = initials(c.name);
        threadName.textContent = c.name;
        threadAbout.textContent = c.about;

        let actions = "";

        if (c.owner && c.status === "pending") {
            actions =
                '<span class="spacer"></span>' +
                '<button type="button" class="mini-btn primary" data-act="approve">Approve</button>' +
                '<button type="button" class="mini-btn" data-act="decline">Decline</button>';
        }

        if (c.owner && c.status === "approved") {
            actions =
                '<span class="spacer"></span>' +
                '<button type="button" class="mini-btn" data-act="returned">Mark as returned</button>';
        }

        threadContext.innerHTML =
            '<strong>' + escapeHtml(c.about) + '</strong>' +
            '<span class="status status-' + c.status + '">' + statusText[c.status] + '</span>' +
            actions;

        threadMessages.innerHTML = c.messages.map(function (m) {
            return (
                '<div class="msg ' + (m.from === "me" ? 'me' : 'them') + '">' +
                    escapeHtml(m.text) +
                    '<small>' + escapeHtml(m.time) + '</small>' +
                '</div>'
            );
        }).join("");

        threadMessages.scrollTop = threadMessages.scrollHeight;

        renderIcons();
    }

    function openConversation(id) {
        activeId = id;
        findConversation(id).unread = 0;
        document.body.classList.add("thread-open");
        renderConversations();
        renderThread();
    }

    list.addEventListener("click", function (event) {
        const row = event.target.closest(".conv");
        if (row) { openConversation(Number(row.dataset.id)); }
    });

    chatBack.addEventListener("click", function () {
        document.body.classList.remove("thread-open");
    });

    threadContext.addEventListener("click", function (event) {

        const button = event.target.closest("button[data-act]");
        if (!button) { return; }

        const c = findConversation(activeId);

        if (button.dataset.act === "approve") { c.status = "approved"; }
        if (button.dataset.act === "decline") { c.status = "declined"; }
        if (button.dataset.act === "returned") { c.status = "returned"; }

        renderThread();
    });

    chatForm.addEventListener("submit", function (event) {

        event.preventDefault();

        const text = chatInput.value.trim();
        if (!text || activeId === null) { return; }

        findConversation(activeId).messages.push({ from: "me", text: text, time: "Now" });

        chatInput.value = "";
        renderConversations();
        renderThread();
    });

    searchInput.addEventListener("input", function () {
        query = searchInput.value;
        renderConversations();
    });

    renderConversations();

    // On a big screen, open the first chat straight away
    if (window.matchMedia("(min-width: 901px)").matches) {
        openConversation(conversations[0].id);
        document.body.classList.remove("thread-open");
    }
}
