(() => {
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const nav = $("nav");
  const menuToggle = $("#menuToggle");
  const modal = $("#m");
  const modalTitle = $("#mt");
  const modalBody = $("#mb");
  const defaultLogin = modalBody.innerHTML;
  const storedLanguage = localStorage.getItem("site-language");
  let language = ["en", "am", "gofigna"].includes(storedLanguage)
    ? storedLanguage
    : "en";
  let slideIndex = 0;
  let toastTimer;
  let passwordChangeRequired = false;
  let currentAdmin = null;
  let taxpayerIncomeRefreshTimer = null;
  let taxpayerManualTransferAvailable = false;
  let taxpayerHasBankAccounts = false;
  let accountFilter = "active";

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.style.display = "none";
    }, 2500);
  }

  function localizedDocumentUrl(path) {
    const url = new URL(path, window.location.origin);
    url.searchParams.set("lang", language);
    return url.href;
  }

  function closeModal() {
    if (passwordChangeRequired) return;
    modal.classList.remove("on");
    modal.classList.remove("is-required");
    modal.classList.remove("modal-wide");
    modalTitle.textContent = "Login";
    modalBody.innerHTML = defaultLogin;
    $("#closeModal").hidden = false;
  }

  const SERVICE_INFO_DETAILS = {
    fayda: {
      title: "National ID (Fayda)",
      subtitle: "Identity registration support",
      image: "assets/images/fayda.jpg",
      imageAlt: "Fayda national identity service",
      lead:
        "Ethiopia's National Digital ID (Fayda) uniquely verifies each taxpayer's identity at the Sawla (Mehal Ketema) Tax Center and links your personal identity to your business tax account.",
      sections: [
        {
          heading: "How Fayda connects to the tax system",
          items: [
            {
              label: "Taxpayer registration & TIN linkage",
              text: "Used by the Registrar Officer to verify the business owner before issuing or updating a Taxpayer Identification Number (TIN).",
            },
            {
              label: "Daily-income assessment & tax records",
              text: "Links official daily-income assessments, reassessment requests, and tax clearance records to one verified owner.",
            },
            {
              label: "Manual tax payment protection",
              text: "Secures taxpayer portal sign-in and ensures Finance verifies bank and wallet transfers before crediting the right tax account.",
            },
            {
              label: "Preventing duplicate accounts",
              text: "Avoids duplicate TIN profiles and misattributed tax liabilities across collection periods.",
            },
          ],
        },
        {
          heading: "What to prepare for registration",
          items: [
            {
              label: "Fayda ID number & copy",
              text: "Your valid Fayda number (up to 32 characters) and a clear Fayda document copy (JPG, PNG, WebP, or PDF).",
            },
            {
              label: "Supporting tax documents",
              text: "TIN document, Kebele or Landlord confirmation, Organization form, and a 3×4 owner photo.",
            },
          ],
        },
      ],
      note:
        "New taxpayers can visit the Registrar Officer desk at Sawla (Mehal Ketema) Tax Center with their Fayda ID. Already registered taxpayers can log in below to check their linked Fayda number and tax status.",
      actions: ["taxpayerLogin", "contact"],
    },
    tin: {
      title: "TIN Number",
      subtitle: "Register and obtain your TIN",
      image: "assets/images/tin2.jpg",
      imageAlt: "TIN registration service",
      lead:
        "Your Taxpayer Identification Number (TIN) uniquely identifies your business across registration, daily-income assessment, tax declarations, and official payment receipts at the Sawla (Mehal Ketema) Tax Center.",
      sections: [
        {
          heading: "How TIN works in the tax system",
          items: [
            {
              label: "Business classification & registry",
              text: "Links your organization name, owner name, Kebele, business area, business condition, tax category, and business type in the official taxpayer registry.",
            },
            {
              label: "Daily-income & tax assessment",
              text: "Required by the Tax Assessment Officer to review your record, assign or reassess daily income, and record the governing tax-law reference.",
            },
            {
              label: "Tax collection & payment receipts",
              text: "Tracks active collection periods, payable tax, grace periods, late penalties, and official payment confirmations.",
            },
            {
              label: "Taxpayer Portal access",
              text: "Lets you log in as a registered taxpayer to check assessments, payment methods, and balance status online.",
            },
          ],
        },
        {
          heading: "Documents required to obtain or update a TIN",
          items: [
            {
              label: "Identity & TIN forms",
              text: "Valid Fayda ID (number and document copy), TIN registration document, and a 3×4 owner photo.",
            },
            {
              label: "Location & organization proof",
              text: "Kebele or Landlord confirmation document and Organization registration form (JPG, PNG, WebP, or PDF).",
            },
          ],
        },
      ],
      note:
        "Visit the Registrar Officer desk at Sawla (Mehal Ketema) Tax Center with your required documents to register and receive your TIN, or sign in to view your active taxpayer profile.",
      actions: ["taxpayerLogin", "contact"],
    },
    cost_sharing: {
      title: "Cost Sharing",
      subtitle: "Contribution guidance",
      image: "assets/images/costshering.jpg",
      imageAlt: "Cost-sharing service",
      lead:
        "Cost-sharing support provides clear guidance on contribution obligations, payment scheduling, and official verification alongside your taxpayer records at the Sawla (Mehal Ketema) Tax Center.",
      sections: [
        {
          heading: "How Cost Sharing connects to the tax system",
          items: [
            {
              label: "Verified taxpayer identification",
              text: "Links cost-sharing records to verified taxpayer identification (TIN and Fayda) when declarations or clearances are reviewed.",
            },
            {
              label: "Transparent payment tracking",
              text: "Ensures contributions and deposit references are recorded accurately with clear period and amount details.",
            },
            {
              label: "Schedule & penalty awareness",
              text: "Helps contributors stay informed on collection deadlines, grace days, and timely settlement.",
            },
            {
              label: "Desk & clearance verification",
              text: "Supports official status confirmation with the Finance and Assessment sections when tax compliance proof is needed.",
            },
          ],
        },
        {
          heading: "What to bring for Cost Sharing support",
          items: [
            {
              label: "Identity & tax references",
              text: "Your National ID (Fayda) copy, TIN number (if registered), and relevant cost-sharing or employment documentation.",
            },
            {
              label: "Prior payment proof",
              text: "Any bank deposit slips or electronic transaction references if verifying previous contributions.",
            },
          ],
        },
      ],
      note:
        "Visit the Finance Officer or Taxpayer Education desk at the Tax Center for contribution schedules and payment assistance, or review published directives under Tax Laws & Publications.",
      actions: ["taxLaws", "contact"],
    },
    e_tax: {
      title: "E-Tax & Online Payment",
      subtitle: "Declare, calculate and pay online",
      image: "assets/images/tax.jpg",
      imageAlt: "Online tax service",
      lead:
        "Estimate your annualized business tax, review your active assessment and collection status, and submit a bank or wallet transfer for Finance to verify.",
      sections: [
        {
          heading: "Tax assessment & payment features",
          items: [
            {
              label: "Business Tax Estimator",
              text: "Calculate annualized income and estimated tax using approved categories and working-day periods (Annual 300 days, Half-year 150 days, Quarter-year 75 days).",
            },
            {
              label: "Live Taxpayer Portal",
              text: "Sign in to inspect your daily income, governing tax-law reference, due dates, grace period, and any late penalty calculation.",
            },
            {
              label: "Supported payment channels",
              text: "Taxpayers can view organization bank and wallet accounts, then submit transfer references for Finance review.",
            },
            {
              label: "Finance-verified settlement",
              text: "Finance checks the transfer reference and amount in the receiving account before recording payment and updating your balance.",
            },
          ],
        },
        {
          heading: "How to estimate and pay",
          items: [
            {
              label: "Step 1 — Estimate or review",
              text: "Use the Business Tax Estimator on the homepage to preview tax amounts, or log in to the Taxpayer Portal to see your official assessment.",
            },
            {
              label: "Step 2 — Complete payment",
              text: "Choose an enabled digital channel in the Taxpayer Portal or submit your CBE deposit reference through the Finance desk.",
            },
          ],
        },
      ],
      note:
        "Open the Business Tax Estimator to calculate an estimate immediately, or log in to your Taxpayer Portal to pay an active tax assessment online.",
      actions: ["estimator", "taxpayerLogin"],
    },
    vision: {
      title: "Vision",
      subtitle: "Our vision",
      image: "assets/images/vesion.jpg",
      imageAlt: "Our vision for the Tax Center",
      lead:
        "A trusted, modern tax administration supporting local development.",
      pageGroup: "organization",
      backSection: "about",
      backLabel: "About Us",
      sections: [
        {
          heading: "Our vision for the community",
          items: [
            {
              label: "Trusted administration",
              text: "Build confidence through reliable, respectful, and consistent service to taxpayers.",
            },
            {
              label: "Modern public service",
              text: "Make tax information and services easier for the community to understand and access.",
            },
            {
              label: "Local development",
              text: "Support the development of Sawla and Mehal Ketema through responsible tax administration.",
            },
          ],
        },
      ],
      note:
        "Our vision guides how the Tax Center serves taxpayers and supports the community.",
      actions: ["contact"],
    },
    mission: {
      title: "Mission",
      subtitle: "Our mission",
      image: "assets/images/mission.jpg",
      imageAlt: "Our mission to serve taxpayers",
      lead:
        "Collect taxes fairly and efficiently while educating and serving taxpayers.",
      pageGroup: "organization",
      backSection: "about",
      backLabel: "About Us",
      sections: [
        {
          heading: "How we carry out our mission",
          items: [
            {
              label: "Fair and efficient collection",
              text: "Administer tax collection clearly and consistently in line with applicable rules.",
            },
            {
              label: "Taxpayer education",
              text: "Help taxpayers understand registration, assessment, payment, and their responsibilities.",
            },
            {
              label: "Respectful service",
              text: "Provide accessible guidance and treat each taxpayer with respect.",
            },
          ],
        },
      ],
      note:
        "The Tax Center works to make compliance understandable and public service dependable.",
      actions: ["contact"],
    },
    values: {
      title: "Values",
      subtitle: "Our values",
      image: "assets/images/value.jpg",
      imageAlt: "The values of the Tax Center",
      lead: "Integrity, transparency, fairness, service, and teamwork.",
      pageGroup: "organization",
      backSection: "about",
      backLabel: "About Us",
      sections: [
        {
          heading: "Principles that guide our work",
          items: [
            {
              label: "Integrity",
              text: "Act honestly and responsibly in every interaction and decision.",
            },
            {
              label: "Transparency",
              text: "Give taxpayers clear information about processes, requirements, and decisions.",
            },
            {
              label: "Fairness",
              text: "Treat taxpayers consistently and apply requirements impartially.",
            },
            {
              label: "Service",
              text: "Listen to taxpayers and provide helpful, timely guidance.",
            },
            {
              label: "Teamwork",
              text: "Work together across the Tax Center to provide coordinated support.",
            },
          ],
        },
      ],
      note:
        "These values shape the way we work with taxpayers and with one another.",
      actions: ["contact"],
    },
  };

  function closeServiceDetailPage() {
    const page = $("#serviceDetailPage");
    if (!page) return;
    document.body.classList.remove("service-page-mode");
    page.hidden = true;
    page.replaceChildren();
  }

  function openServiceDetailPage(serviceKey) {
    const detail = SERVICE_INFO_DETAILS[serviceKey];
    const page = $("#serviceDetailPage");
    if (!detail || !page) return;

    closeModal();

    const headerBand = document.createElement("div");
    headerBand.className = "service-page-header";
    const headerWrap = document.createElement("div");
    headerWrap.className = "wrap";
    const backSection = detail.backSection || "services";
    const backLabel = detail.backLabel || "Services";

    const topbar = document.createElement("div");
    topbar.className = "service-page-topbar";

    const backButton = document.createElement("button");
    backButton.type = "button";
    backButton.className = "service-page-back";
    backButton.textContent = `← Back to ${backLabel}`;
    backButton.addEventListener("click", () => {
      closeServiceDetailPage();
      $(`#${backSection}`).scrollIntoView({ behavior: "smooth", block: "start" });
    });

    const switcher = document.createElement("div");
    switcher.className = "service-page-tabs";
    switcher.setAttribute("role", "navigation");
    switcher.setAttribute(
      "aria-label",
      detail.pageGroup === "organization"
        ? "Organization information"
        : "Tax center services",
    );
    Object.entries(SERVICE_INFO_DETAILS)
      .filter(
        ([, entry]) =>
          (entry.pageGroup || "services") ===
          (detail.pageGroup || "services"),
      )
      .forEach(([key, entry]) => {
        const tab = document.createElement("button");
        tab.type = "button";
        tab.className = `service-page-tab${key === serviceKey ? " is-active" : ""}`;
        tab.textContent = entry.title;
        tab.addEventListener("click", () => openServiceDetailPage(key));
        switcher.append(tab);
      });

    topbar.append(backButton, switcher);

    const headerGrid = document.createElement("div");
    headerGrid.className = "service-page-header-grid";

    const headerText = document.createElement("div");
    const eyebrow = document.createElement("span");
    eyebrow.className = "service-page-eyebrow";
    eyebrow.textContent = detail.subtitle;
    const h1 = document.createElement("h1");
    h1.textContent = detail.title;
    const lead = document.createElement("p");
    lead.className = "service-page-lead";
    lead.textContent = detail.lead;
    headerText.append(eyebrow, h1, lead);

    const photo = document.createElement("img");
    photo.className = "service-page-photo";
    photo.src = detail.image;
    photo.alt = detail.imageAlt;

    headerGrid.append(headerText, photo);
    headerWrap.append(topbar, headerGrid);
    headerBand.append(headerWrap);

    const bodyBand = document.createElement("div");
    bodyBand.className = "service-page-body";
    const bodyWrap = document.createElement("div");
    bodyWrap.className = "wrap";

    const grid = document.createElement("div");
    grid.className = "service-page-grid";

    detail.sections.forEach((section) => {
      const panel = document.createElement("section");
      panel.className = "admin-panel service-detail-panel";
      const heading = document.createElement("h2");
      heading.textContent = section.heading;
      const list = document.createElement("ul");
      section.items.forEach((entry) => {
        const li = document.createElement("li");
        const strong = document.createElement("strong");
        strong.textContent = `${entry.label}: `;
        li.append(strong, document.createTextNode(entry.text));
        list.append(li);
      });
      panel.append(heading, list);
      grid.append(panel);
    });

    bodyWrap.append(grid);

    if (detail.note) {
      const note = document.createElement("p");
      note.className = "service-detail-note service-page-note";
      note.textContent = detail.note;
      bodyWrap.append(note);
    }

    const actions = document.createElement("div");
    actions.className = "service-detail-actions service-page-actions";

    const actionBuilders = {
      taxpayerLogin: () => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn";
        btn.textContent = "Taxpayer login";
        btn.addEventListener("click", () => {
          $("#taxpayerLoginButton").click();
        });
        return btn;
      },
      estimator: () => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn";
        btn.textContent = "Open Business Tax Estimator";
        btn.addEventListener("click", () => {
          closeServiceDetailPage();
          $("#calc").scrollIntoView({ behavior: "smooth", block: "start" });
        });
        return btn;
      },
      taxLaws: () => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn";
        btn.textContent = "Review Tax Laws & Publications";
        btn.addEventListener("click", () => {
          closeServiceDetailPage();
          $("#laws").scrollIntoView({ behavior: "smooth", block: "start" });
        });
        return btn;
      },
      contact: () => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn btn-secondary";
        btn.textContent = "Contact Tax Center";
        btn.addEventListener("click", () => {
          closeServiceDetailPage();
          $("#contact").scrollIntoView({ behavior: "smooth", block: "start" });
        });
        return btn;
      },
    };

    detail.actions.forEach((actionKey) => {
      if (actionBuilders[actionKey]) {
        actions.append(actionBuilders[actionKey]());
      }
    });

    const backAction = document.createElement("button");
    backAction.type = "button";
    backAction.className = "btn btn-secondary";
    backAction.textContent = `Back to ${backLabel}`;
    backAction.addEventListener("click", () => {
      closeServiceDetailPage();
      $(`#${backSection}`).scrollIntoView({ behavior: "smooth", block: "start" });
    });
    actions.append(backAction);

    bodyWrap.append(actions);
    bodyBand.append(bodyWrap);
    page.replaceChildren(headerBand, bodyBand);
    page.hidden = false;
    document.body.classList.add("service-page-mode");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function openServiceDetailModal(card) {
    if (card.dataset.serviceKey && SERVICE_INFO_DETAILS[card.dataset.serviceKey]) {
      openServiceDetailPage(card.dataset.serviceKey);
      return;
    }
    openInfo(card.dataset.infoTitle, card.dataset.infoBody);
  }

  function openInfo(title, body) {
    modalTitle.textContent = title;
    const message = document.createElement("p");
    message.textContent = body;
    modalBody.replaceChildren(message);
    modal.classList.add("on");
  }

  async function apiRequest(url, options) {
    const requestOptions = { credentials: "same-origin", ...options };
    requestOptions.headers = { ...(requestOptions.headers || {}) };
    if (requestOptions.body && !(requestOptions.body instanceof FormData)) {
      requestOptions.headers["Content-Type"] = "application/json";
    }

    const response = await fetch(url, requestOptions);
    const contentType = response.headers.get("content-type") || "";
    let result = {};
    if (response.status !== 204) {
      if (!contentType.includes("application/json") &&
          !contentType.includes("+json")) {
        const error = new Error(
          "The API returned a non-JSON response. Refresh the page, and restart the server if the problem continues.",
        );
        error.status = response.status;
        throw error;
      }
      try {
        result = await response.json();
      } catch {
        const error = new Error("The API returned malformed JSON.");
        error.status = response.status;
        throw error;
      }
    }
    if (!response.ok) {
      const error = new Error(result.error || "The request failed.");
      error.code = result.code;
      error.status = response.status;
      if (error.code === "PASSWORD_CHANGE_REQUIRED") {
        requirePasswordChange();
      } else if (error.status === 401 && currentAdmin) {
        currentAdmin = null;
        passwordChangeRequired = false;
        document.body.classList.remove("admin-mode");
        ["adminDashboard", "managerDashboard", "financeDashboard", "registrarDashboard", "taxAssessmentDashboard"].forEach((id) => {
          $(`#${id}`).hidden = true;
        });
        openLoginModal();
        setAuthError("Your session expired. Please log in again.");
      }
      throw error;
    }
    return result;
  }

  function setAuthError(message) {
    const error = $("#authError");
    if (!error) return;
    error.textContent = message;
    error.hidden = !message;
  }

  function openLoginModal() {
    passwordChangeRequired = false;
    modal.classList.remove("is-required");
    $("#closeModal").hidden = false;
    modalTitle.textContent = "Login";
    modalBody.innerHTML = defaultLogin;
    modal.classList.add("on");
    $("#loginUsername").focus();
  }

  function openTaxpayerLoginModal() {
    passwordChangeRequired = false;
    modal.classList.remove("is-required");
    $("#closeModal").hidden = false;
    modalTitle.textContent = "Taxpayer login";
    modalBody.innerHTML = `
      <form id="taxpayerLoginForm">
        <label for="taxpayerTin">TIN number</label>
        <input id="taxpayerTin" name="tinNumber" required autocomplete="username">
        <label for="taxpayerPassword">Password</label>
        <input id="taxpayerPassword" name="password" type="password" required autocomplete="current-password">
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Login</button>
      </form>`;
    modal.classList.add("on");
    $("#taxpayerTin").focus();
  }

  function openTaxpayerSelfPasswordChange() {
    passwordChangeRequired = false;
    modal.classList.remove("is-required");
    $("#closeModal").hidden = false;
    modalTitle.textContent = "Change taxpayer password";
    modalBody.innerHTML = `
      <form id="taxpayerSelfChangePasswordForm">
        <label for="taxpayerCurrentPassword">Current password</label>
        <input id="taxpayerCurrentPassword" name="currentPassword" type="password" required autocomplete="current-password">
        <label for="taxpayerSelfNewPassword">New password (at least 12 characters)</label>
        <input id="taxpayerSelfNewPassword" name="newPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <label for="taxpayerSelfConfirmPassword">Confirm new password</label>
        <input id="taxpayerSelfConfirmPassword" name="confirmPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Save password</button>
      </form>`;
    modal.classList.add("on");
    $("#taxpayerSelfNewPassword").focus();
  }

  function requireTaxpayerPasswordChange() {
    passwordChangeRequired = true;
    modal.classList.add("is-required", "on");
    $("#closeModal").hidden = true;
    modalTitle.textContent = "Change taxpayer password";
    modalBody.innerHTML = `
      <form id="taxpayerChangePasswordForm">
        <p class="sub">Set a new password before opening your taxpayer portal.</p>
        <label for="taxpayerNewPassword">New password</label>
        <input id="taxpayerNewPassword" name="newPassword" type="password" minlength="12" maxlength="72" required>
        <label for="taxpayerConfirmPassword">Confirm new password</label>
        <input id="taxpayerConfirmPassword" name="confirmPassword" type="password" minlength="12" maxlength="72" required>
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Change password</button>
      </form>`;
  }

  async function openAdminProfileModal() {
    if (!currentAdmin) return;
    let account = currentAdmin;
    try {
      const result = await apiRequest("/api/auth/profile");
      if (result.account) {
        account = result.account;
        currentAdmin = account;
      }
    } catch (error) {
      showToast(error.message);
      return;
    }

    passwordChangeRequired = false;
    modal.classList.remove("is-required");
    modal.classList.add("modal-wide");
    $("#closeModal").hidden = false;
    modalTitle.textContent = "Admin information";

    const todayIso = new Date().toISOString().slice(0, 10);

    const renderProfileModal = (profileData, startInEditMode = false) => {
      const container = document.createElement("div");
      container.className = "admin-profile-modal";

      const header = document.createElement("div");
      header.className = "admin-profile-header";

      const photoWrap = document.createElement("div");
      photoWrap.className = "admin-profile-avatar-wrap";
      const avatar = document.createElement("img");
      avatar.className = "admin-profile-avatar";
      avatar.dataset.adminModalPhoto = "";
      avatar.src = profileData.profile_photo || "assets/profiles image/default.jpg";
      avatar.alt = profileData.full_name || profileData.username;

      const changePhotoBtn = document.createElement("button");
      changePhotoBtn.type = "button";
      changePhotoBtn.className = "chip";
      changePhotoBtn.textContent = "Change photo";
      changePhotoBtn.addEventListener("click", () => {
        const input = $("#adminDashboard [data-profile-photo-input]");
        if (input) input.click();
      });
      photoWrap.append(avatar, changePhotoBtn);

      const summary = document.createElement("div");
      summary.className = "admin-profile-summary";
      const nameHeading = document.createElement("h4");
      nameHeading.textContent = profileData.full_name || profileData.username;
      const metaRow = document.createElement("div");
      metaRow.className = "admin-profile-badges";

      const roleBadge = document.createElement("span");
      roleBadge.className = "publication-badge";
      roleBadge.textContent = roleLabel(profileData.role);
      const idBadge = document.createElement("span");
      idBadge.className = "admin-profile-meta-pill";
      idBadge.textContent = profileData.employee_id || "No Employee ID";
      const statusBadge = document.createElement("span");
      statusBadge.className = "admin-profile-meta-pill";
      statusBadge.textContent = profileData.is_active === false ? "Inactive" : "Active";
      metaRow.append(roleBadge, idBadge, statusBadge);

      const usernameLine = document.createElement("p");
      usernameLine.className = "admin-profile-username";
      usernameLine.textContent = `@${profileData.username}`;
      summary.append(nameHeading, usernameLine, metaRow);

      header.append(photoWrap, summary);
      container.append(header);

      const viewPanel = document.createElement("div");
      viewPanel.id = "adminProfileView";
      viewPanel.hidden = startInEditMode;

      const infoGrid = document.createElement("dl");
      infoGrid.className = "admin-profile-grid";
      const fields = [
        ["Full name", profileData.full_name || "Not set"],
        ["Username", profileData.username || "—"],
        ["Role", roleLabel(profileData.role)],
        ["Employee ID", profileData.employee_id || "Not set"],
        ["Department", profileData.department || "Not set"],
        ["Phone number", profileData.phone || "Not set"],
        ["Email address", profileData.email || "Not set"],
        ["Gender", profileData.gender || "Not set"],
        ["Date of birth", profileData.date_of_birth || "Not set"],
        ["Account status", profileData.is_active === false ? "Inactive" : "Active"],
        ["Last login", formatDate(profileData.last_login_at)],
        ["Account created", formatDate(profileData.created_at)],
      ];
      fields.forEach(([labelText, valueText]) => {
        const item = document.createElement("div");
        item.className = "admin-profile-field";
        const dt = document.createElement("dt");
        dt.textContent = labelText;
        const dd = document.createElement("dd");
        dd.textContent = valueText;
        item.append(dt, dd);
        infoGrid.append(item);
      });
      viewPanel.append(infoGrid);

      const viewActions = document.createElement("div");
      viewActions.className = "service-detail-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn";
      editBtn.textContent = "Edit information";

      const idCardBtn = document.createElement("button");
      idCardBtn.type = "button";
      idCardBtn.className = "btn btn-secondary";
      idCardBtn.textContent = "View ID card";
      idCardBtn.addEventListener("click", () => {
        window.open(
          localizedDocumentUrl(
            `/api/admin/accounts/${encodeURIComponent(profileData.id)}/id-card`,
          ),
          "_blank",
          "noopener,noreferrer",
        );
      });

      const passwordBtn = document.createElement("button");
      passwordBtn.type = "button";
      passwordBtn.className = "btn btn-secondary";
      passwordBtn.textContent = "Change password";
      passwordBtn.addEventListener("click", () => {
        modal.classList.remove("modal-wide");
        openSelfPasswordChange();
      });

      viewActions.append(editBtn, idCardBtn, passwordBtn);
      viewPanel.append(viewActions);

      const form = document.createElement("form");
      form.id = "adminProfileEditForm";
      form.className = "admin-profile-form";
      form.hidden = !startInEditMode;

      const formGrid = document.createElement("div");
      formGrid.className = "admin-profile-form-grid";

      const makeInputField = (id, name, labelText, value, options = {}) => {
        const wrap = document.createElement("div");
        const label = document.createElement("label");
        label.htmlFor = id;
        label.textContent = labelText;
        const input = document.createElement("input");
        input.id = id;
        input.name = name;
        input.type = options.type || "text";
        input.value = value || "";
        if (options.required) input.required = true;
        if (options.maxLength) input.maxLength = options.maxLength;
        if (options.max) input.max = options.max;
        if (options.placeholder) input.placeholder = options.placeholder;
        if (options.autocomplete) input.autocomplete = options.autocomplete;
        wrap.append(label, input);
        return { wrap, input };
      };

      const fullNameField = makeInputField(
        "adminProfileFullName",
        "fullName",
        "Full name",
        profileData.full_name,
        { required: true, maxLength: 120, autocomplete: "name", placeholder: "Full name" },
      );
      const usernameField = makeInputField(
        "adminProfileUsername",
        "username",
        "Username",
        profileData.username,
        { required: true, maxLength: 32, autocomplete: "username", placeholder: "3–32 characters" },
      );
      const employeeIdField = makeInputField(
        "adminProfileEmployeeId",
        "employeeId",
        "Employee ID",
        profileData.employee_id,
        { maxLength: 32, placeholder: "e.g. GSZ-ADM-0001" },
      );
      const departmentField = makeInputField(
        "adminProfileDepartment",
        "department",
        "Department",
        profileData.department,
        { maxLength: 120, placeholder: "Department or office" },
      );
      const phoneField = makeInputField(
        "adminProfilePhone",
        "phone",
        "Phone number",
        profileData.phone,
        { type: "tel", maxLength: 32, autocomplete: "tel", placeholder: "+251 ..." },
      );
      const emailField = makeInputField(
        "adminProfileEmail",
        "email",
        "Email address",
        profileData.email,
        { type: "email", maxLength: 160, autocomplete: "email", placeholder: "name@example.com" },
      );

      const genderWrap = document.createElement("div");
      const genderLabel = document.createElement("label");
      genderLabel.htmlFor = "adminProfileGender";
      genderLabel.textContent = "Gender";
      const genderSelect = document.createElement("select");
      genderSelect.id = "adminProfileGender";
      genderSelect.name = "gender";
      [["", "Select gender"], ["Female", "Female"], ["Male", "Male"], ["Other", "Other"]].forEach(
        ([val, text]) => {
          const opt = document.createElement("option");
          opt.value = val;
          opt.textContent = text;
          opt.selected = (profileData.gender || "") === val;
          genderSelect.append(opt);
        },
      );
      genderWrap.append(genderLabel, genderSelect);

      const dobField = makeInputField(
        "adminProfileDob",
        "dateOfBirth",
        "Date of birth",
        profileData.date_of_birth,
        { type: "date", max: todayIso },
      );

      formGrid.append(
        fullNameField.wrap,
        usernameField.wrap,
        employeeIdField.wrap,
        departmentField.wrap,
        phoneField.wrap,
        emailField.wrap,
        genderWrap,
        dobField.wrap,
      );

      const errorBox = document.createElement("p");
      errorBox.className = "form-error";
      errorBox.id = "authError";
      errorBox.setAttribute("role", "alert");
      errorBox.hidden = true;

      const formActions = document.createElement("div");
      formActions.className = "service-detail-actions";
      const saveBtn = document.createElement("button");
      saveBtn.type = "submit";
      saveBtn.className = "btn";
      saveBtn.textContent = "Save changes";
      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn btn-secondary";
      cancelBtn.textContent = "Cancel";
      formActions.append(saveBtn, cancelBtn);

      form.append(formGrid, errorBox, formActions);

      editBtn.addEventListener("click", () => {
        viewPanel.hidden = true;
        form.hidden = false;
        setAuthError("");
        fullNameField.input.focus();
      });

      cancelBtn.addEventListener("click", () => {
        form.hidden = true;
        viewPanel.hidden = false;
        setAuthError("");
      });

      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        setAuthError("");
        saveBtn.disabled = true;
        try {
          const updated = await apiRequest("/api/auth/profile", {
            method: "PUT",
            body: JSON.stringify({
              fullName: fullNameField.input.value,
              username: usernameField.input.value,
              employeeId: employeeIdField.input.value,
              department: departmentField.input.value,
              phone: phoneField.input.value,
              email: emailField.input.value,
              gender: genderSelect.value,
              dateOfBirth: dobField.input.value,
            }),
          });
          currentAdmin = updated.account;
          const adminDash = $("#adminDashboard");
          updateProfileMenu(
            adminDash,
            currentAdmin.full_name || currentAdmin.username,
            currentAdmin.role,
            currentAdmin.profile_photo,
          );
          updateDashboardMenu(
            adminDash,
            currentAdmin.full_name || currentAdmin.username,
          );
          renderProfileModal(currentAdmin, false);
          if (!adminDash.hidden) {
            loadAdminDashboard().catch((err) => showToast(err.message));
          }
          showToast("Admin information updated.");
        } catch (error) {
          setAuthError(error.message);
        } finally {
          saveBtn.disabled = false;
        }
      });

      container.append(viewPanel, form);
      modalBody.replaceChildren(container);
    };

    renderProfileModal(account, false);
    modal.classList.add("on");
  }

  function requirePasswordChange() {
    passwordChangeRequired = true;
    modal.classList.add("is-required", "on");
    $("#closeModal").hidden = true;
    modalTitle.textContent = "Change your password";
    modalBody.innerHTML = `
      <form id="changePasswordForm">
        <p class="sub">Set a new password before opening the administrator dashboard.</p>
        <label for="newPassword">New password (at least 12 characters; max 72 bytes)</label>
        <input id="newPassword" name="newPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <label for="confirmPassword">Confirm new password</label>
        <input id="confirmPassword" name="confirmPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Change password</button>
      </form>`;
    $("#newPassword").focus();
  }

  function showTemporaryPassword(label, password) {
    const message = $("#adminMessage");
    const code = document.createElement("code");
    code.textContent = password;
    message.replaceChildren(
      document.createTextNode(`${label} Temporary password (shown once): `),
      code,
    );
    message.hidden = false;
  }

  function formatDate(value) {
    return value
      ? new Date(value).toLocaleString(
          language === "am" ? "am-ET" : "en-GB",
        )
      : "Never";
  }

  function formatNumber(value, options) {
    return Number(value).toLocaleString(
      language === "am" ? "am-ET" : "en-GB",
      options,
    );
  }

  function openSelfPasswordChange() {
    passwordChangeRequired = false;
    modal.classList.remove("is-required");
    $("#closeModal").hidden = false;
    modalTitle.textContent = "Change account password";
    modalBody.innerHTML = `
      <form id="selfChangePasswordForm">
        <p class="sub">Set a new password for your current staff account.</p>
        <label for="selfCurrentPassword">Current password</label>
        <input id="selfCurrentPassword" name="currentPassword" type="password" required autocomplete="current-password">
        <label for="selfNewPassword">New password (at least 12 characters)</label>
        <input id="selfNewPassword" name="newPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <label for="selfConfirmPassword">Confirm new password</label>
        <input id="selfConfirmPassword" name="confirmPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Save password</button>
      </form>`;
    modal.classList.add("on");
    $("#selfNewPassword").focus();
  }

  function roleLabel(role) {
    const labels = {
      system_administrator: "System Administrator",
      manager: "Manager",
      registrar_officer: "Registrar Officer",
      finance_officer: "Finance Officer",
      tax_assessment_officer: "Tax Assessment Officer",
      taxpayer: "Taxpayer",
    };
    return labels[role] || role;
  }

  function updateDashboardMenu(dashboard, name) {
    dashboard.querySelector("[data-dashboard-menu-name]").textContent =
      name || "Account";
  }

  function showDashboardOverview(dashboard) {
    dashboard
      .querySelectorAll("[data-dashboard-filter-hidden]")
      .forEach((section) =>
        section.removeAttribute("data-dashboard-filter-hidden"),
      );
    dashboard.classList.remove("dashboard-single-activity");
    dashboard.querySelector("[data-dashboard-back]").hidden = true;
  }

  function showDashboardActivity(dashboard, destination) {
    const activity =
      destination.closest(".dashboard-section") || destination;
    dashboard.querySelectorAll(".dashboard-section").forEach((section) => {
      if (section === activity || section.contains(activity)) {
        section.removeAttribute("data-dashboard-filter-hidden");
      } else {
        section.setAttribute("data-dashboard-filter-hidden", "");
      }
    });
    dashboard.classList.add("dashboard-single-activity");
    dashboard.querySelector("[data-dashboard-back]").hidden = false;
    activity.scrollIntoView({ behavior: "smooth", block: "start" });
  }


  function setupDashboardMenu(menu) {
    const panel = menu.querySelector(".dashboard-menu-panel");
    const identity = panel.querySelector(".dashboard-menu-identity");
    const closeButton = document.createElement("button");
    closeButton.className = "dashboard-menu-close";
    closeButton.type = "button";
    closeButton.setAttribute("aria-label", "Close dashboard menu");
    closeButton.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
    identity.append(closeButton);

    const closeMenu = () => {
      menu.open = false;
      menu.querySelector("summary").focus({ preventScroll: true });
    };
    closeButton.addEventListener("click", closeMenu);

    menu.addEventListener("toggle", () => {
      if (menu.open) {
        closeButton.focus({ preventScroll: true });
      }
    });
    panel.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", closeMenu);
    });
  }

  function updateProfileMenu(dashboard, name, role, photoUrl) {
    dashboard.querySelector("[data-profile-name]").textContent =
      name || "Account";
    dashboard.querySelector("[data-profile-role]").textContent =
      roleLabel(role);
    const photo = dashboard.querySelector("[data-profile-photo]");
    const fallback = dashboard.querySelector("[data-profile-photo-fallback]");
    const trigger = dashboard.querySelector(".profile-menu-trigger");
    let triggerPhoto = trigger?.querySelector("[data-profile-trigger-photo]");
    const officeImage = "assets/profiles image/default.jpg";
    if (trigger && !triggerPhoto) {
      triggerPhoto = document.createElement("img");
      triggerPhoto.dataset.profileTriggerPhoto = "";
      triggerPhoto.alt = "Office";
      trigger.insertBefore(triggerPhoto, trigger.firstChild);
    }
    const triggerImageUrl = photoUrl || officeImage;
    if (trigger && triggerPhoto) {
      triggerPhoto.src = triggerImageUrl;
    }
    if (photoUrl) {
      photo.src = photoUrl;
      photo.hidden = false;
      if (fallback) fallback.hidden = true;
    } else {
      photo.removeAttribute("src");
      photo.hidden = true;
      if (fallback) fallback.hidden = false;
    }
  }

  function updateHeadOfCenterPhoto(photoUrl) {
    const photo = $("#headOfCenterPhoto");
    const fallback = $("#headOfCenterPhotoFallback");
    photo.src = photoUrl || "assets/images/sawula_build.jpg";
    photo.hidden = false;
    if (fallback) fallback.hidden = true;
    photo.onerror = () => {
      photo.hidden = true;
      if (fallback) fallback.hidden = false;
    };
  }

  function setupProfilePhotoChange() {
    $$("[data-profile-photo-button]").forEach((button) => {
      button.addEventListener("click", () => {
        button.parentElement.querySelector("[data-profile-photo-input]").click();
      });
    });

    $$("[data-profile-photo-input]").forEach((input) => {
      input.addEventListener("change", async () => {
        const file = input.files[0];
        if (!file || !currentAdmin) return;

        const formData = new FormData();
        formData.append("profilePhoto", file);
        const button = input.parentElement.querySelector("[data-profile-photo-button]");
        input.disabled = true;
        button.disabled = true;
        try {
          const result = await apiRequest("/api/auth/profile-photo", {
            method: "POST",
            body: formData,
          });
          currentAdmin.profile_photo = result.profile_photo;
          const modalPhoto = modalBody.querySelector("[data-admin-modal-photo]");
          if (modalPhoto) {
            modalPhoto.src = result.profile_photo || "assets/profiles image/default.jpg";
          }
          if (currentAdmin.role === "manager") {
            updateHeadOfCenterPhoto(result.profile_photo);
          }
          [
            "adminDashboard",
            "managerDashboard",
            "financeDashboard",
            "registrarDashboard",
            "taxAssessmentDashboard",
          ].forEach((id) => {
            const dashboard = $(`#${id}`);
            if (!dashboard.hidden) {
              updateProfileMenu(
                dashboard,
                currentAdmin.full_name || currentAdmin.username,
                currentAdmin.role,
                currentAdmin.profile_photo,
              );
            }
          });
          showToast("Profile photo updated.");
        } catch (error) {
          showToast(error.message);
        } finally {
          input.value = "";
          input.disabled = false;
          button.disabled = false;
        }
      });
    });
  }

  function createAccountAction(label, action, danger = false) {
    const button = document.createElement("button");
    button.className = "chip";
    button.type = "button";
    button.textContent = label;
    if (danger) button.className += " danger";
    button.addEventListener("click", async () => {
      if (danger && !window.confirm(`${label}? This action may be permanent.`)) return;
      button.disabled = true;
      try {
        await action();
        await loadAdminDashboard();
      } catch (error) {
        showToast(error.message);
      } finally {
        button.disabled = false;
      }
    });
    return button;
  }

  function accountAction(url, method) {
    return apiRequest(url, { method });
  }

  async function resetAccountPassword(account) {
    modalTitle.textContent = `Reset password — ${account.username}`;
    modalBody.innerHTML = `
      <form id="resetPasswordForm">
        <p class="sub">Set a new temporary password. It must be changed after the account owner logs in.</p>
        <label for="resetNewPassword">New password</label>
        <input id="resetNewPassword" name="newPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <label for="resetConfirmPassword">Confirm password</label>
        <input id="resetConfirmPassword" name="confirmPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Save password</button>
      </form>`;
    modalBody.dataset.resetAccountId = account.id;
    modal.classList.add("on");
    $("#resetNewPassword").focus();
  }

  function resetTaxpayerPassword(taxpayer) {
    modalTitle.textContent = `Reset password — ${taxpayer.tin_number}`;
    modalBody.innerHTML = `
      <form id="resetTaxpayerPasswordForm">
        <p class="sub">Set a temporary password. The taxpayer must change it after logging in.</p>
        <label for="resetTaxpayerNewPassword">Temporary password (at least 12 characters)</label>
        <input id="resetTaxpayerNewPassword" name="newPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <label for="resetTaxpayerConfirmPassword">Confirm temporary password</label>
        <input id="resetTaxpayerConfirmPassword" name="confirmPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password">
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Save temporary password</button>
      </form>`;
    modalBody.dataset.resetTaxpayerId = taxpayer.id;
    modal.classList.add("on");
    $("#resetTaxpayerNewPassword").focus();
  }

  function renderAdminAccounts(accounts) {
    const body = $("#adminAccounts");
    body.replaceChildren();
    const visibleAccounts = accounts.filter((account) =>
      accountFilter === "trash" ? account.is_trashed : !account.is_trashed,
    );
    if (!visibleAccounts.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 5;
      cell.textContent = accountFilter === "trash"
        ? "The trash is empty."
        : "No active system accounts.";
      row.append(cell);
      body.append(row);
      return;
    }
    visibleAccounts.forEach((account) => {
      const row = document.createElement("tr");
      const username = document.createElement("td");
      username.textContent = account.full_name
        ? `${account.full_name} (${account.username})`
        : account.username;
      const role = document.createElement("td");
      if (account.is_trashed) {
        role.textContent = roleLabel(account.role);
      } else {
        const roleSelect = document.createElement("select");
        roleSelect.setAttribute("aria-label", `Role for ${account.username}`);
        [["system_administrator", "System Administrator"], ["manager", "Manager"], ["registrar_officer", "Registrar Officer"], ["finance_officer", "Finance Officer"], ["tax_assessment_officer", "Tax Assessment Officer"]].forEach(([value, label]) => {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = label;
          option.selected = account.role === value;
          roleSelect.append(option);
        });
        roleSelect.disabled = String(account.id) === String(currentAdmin.id);
        roleSelect.addEventListener("change", async () => {
          roleSelect.disabled = true;
          try {
            await apiRequest(`/api/admin/accounts/${encodeURIComponent(account.id)}/role`, {
              method: "PATCH",
              body: JSON.stringify({ role: roleSelect.value }),
            });
            await loadAdminDashboard();
          } catch (error) {
            showToast(error.message);
            roleSelect.disabled = false;
          }
        });
        role.append(roleSelect);
      }
      const status = document.createElement("td");
      status.textContent = account.is_trashed
        ? "In trash"
        : account.is_active ? "Active" : "Deactivated";
      const lastLogin = document.createElement("td");
      lastLogin.textContent = formatDate(account.last_login_at);
      const actions = document.createElement("td");
      const actionGroup = document.createElement("div");
      actionGroup.className = "admin-actions";

      if (account.is_trashed) {
        actionGroup.append(
          createAccountAction("Restore", () => accountAction(
            `/api/admin/accounts/${encodeURIComponent(account.id)}/restore`,
            "POST",
          )),
          createAccountAction("Delete permanently", () => accountAction(
            `/api/admin/accounts/${encodeURIComponent(account.id)}`,
            "DELETE",
          ), true),
        );
      } else {
        actionGroup.append(
          createAccountAction("View ID card", () => {
            window.open(
              localizedDocumentUrl(
                `/api/admin/accounts/${encodeURIComponent(account.id)}/id-card`,
              ),
              "_blank",
              "noopener,noreferrer",
            );
          }),
          createAccountAction("Reset password", () => resetAccountPassword(account)),
          createAccountAction(account.is_active ? "Deactivate" : "Activate", () => apiRequest(
            `/api/admin/accounts/${encodeURIComponent(account.id)}/status`,
            { method: "PATCH", body: JSON.stringify({ active: !account.is_active }) },
          ).then(loadAdminDashboard)),
          createAccountAction("Move to trash", () => accountAction(
            `/api/admin/accounts/${encodeURIComponent(account.id)}/trash`,
            "POST",
          ), true),
        );
      }
      actions.append(actionGroup);
      row.append(username, role, status, lastLogin, actions);
      body.append(row);
    });
  }

  function renderAdminActivity(activity) {
    const list = $("#adminActivity");
    list.replaceChildren();
    if (!activity.length) {
      const item = document.createElement("li");
      item.textContent = "No account activity yet.";
      list.append(item);
      return;
    }
    activity.forEach((entry) => {
      const item = document.createElement("li");
      const time = document.createElement("time");
      time.dateTime = entry.created_at;
      time.textContent = formatDate(entry.created_at);
      item.append(time, document.createTextNode(
        `${entry.action.replaceAll("_", " ")} — ${entry.target_username} (by ${entry.actor_username || "former administrator"})`,
      ));
      list.append(item);
    });
  }

  function renderOverview(overview) {
    const counts = overview.accounts;
    $("#statTotal").textContent = counts.total;
    $("#statActive").textContent = counts.active;
    $("#statInactive").textContent = counts.inactive;
    $("#statTrash").textContent = counts.trashed;
    $("#systemEnvironment").textContent =
      `${overview.system.environment} environment`;

    const roleCounts = [
      ["System Administrator", counts.system_administrators, "#14532d"],
      ["Manager", counts.managers, "#3b82f6"],
      ["Registrar Officer", counts.registrar_officers, "#f59e0b"],
      ["Finance Officer", counts.finance_officers, "#8b5cf6"],
      ["Tax Assessment Officer", counts.tax_assessment_officers, "#0f766e"],
    ];
    const totalRoles = roleCounts.reduce((sum, item) => sum + item[1], 0);
    let cursor = 0;
    const segments = roleCounts.map(([, count, color]) => {
      const start = cursor;
      cursor += totalRoles ? (count / totalRoles) * 100 : 0;
      return `${color} ${start}% ${cursor}%`;
    });
    $("#rolePie").style.background =
      totalRoles ? `conic-gradient(${segments.join(", ")})` : "conic-gradient(#dce6df 0 100%)";
    const legend = $("#roleLegend");
    legend.replaceChildren();
    roleCounts.forEach(([label, count, color]) => {
      const item = document.createElement("span");
      item.className = "legend-item";
      const dot = document.createElement("i");
      dot.style.background = color;
      item.append(dot, document.createTextNode(`${label}: ${count}`));
      legend.append(item);
    });

    const chart = $("#activityChart");
    chart.replaceChildren();
    const max = Math.max(1, ...overview.activity.map((entry) => entry.count));
    overview.activity.forEach((entry) => {
      const item = document.createElement("div");
      item.className = "bar-item";
      const bar = document.createElement("i");
      bar.style.height = `${Math.max(5, (entry.count / max) * 150)}px`;
      bar.title = `${entry.count} actions`;
      const label = document.createElement("span");
      label.textContent = new Date(entry.day).toLocaleDateString(
        language === "am" ? "am-ET" : "en-GB",
        {
        weekday: "short",
        },
      );
      item.append(bar, label);
      chart.append(item);
    });
  }

  async function loadAdminDashboard() {
    const [accountsResult, activityResult, overviewResult] = await Promise.all([
      apiRequest("/api/admin/accounts"),
      apiRequest("/api/admin/activity"),
      apiRequest("/api/admin/overview"),
    ]);
    renderAdminAccounts(accountsResult.accounts);
    renderAdminActivity(activityResult.activity);
    renderOverview(overviewResult);
  }

  async function loadAttendancePrompt(containerId) {
    const result = await apiRequest("/api/attendance/active");
    const container = $(`#${containerId}`);
    container.replaceChildren();
    container.hidden = !result.session;
    if (!result.session) return;
    if (result.record?.status === "pending") {
      const expires = new Date(result.session.expires_at).getTime();
      container.innerHTML = `<strong>${result.session.period} attendance is open</strong>
        <div id="${containerId}Countdown" class="attendance-countdown"></div>
        <button class="btn" type="button" id="${containerId}Present">I am present</button>`;
      $(`#${containerId}Present`).addEventListener("click", async () => {
        try {
          await apiRequest("/api/attendance/present", { method: "POST" });
          container.hidden = true;
          showToast("Attendance recorded as present.");
        } catch (error) {
          showToast(error.message);
          await loadAttendancePrompt(containerId);
        }
      });
      const countdown = $(`#${containerId}Countdown`);
      const timer = setInterval(async () => {
        const remaining = Math.max(0, expires - Date.now());
        const seconds = Math.ceil(remaining / 1000);
        countdown.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} remaining`;
        if (remaining <= 0) {
          clearInterval(timer);
          await loadAttendancePrompt(containerId);
        }
      }, 1000);
    } else if (result.record) {
      container.hidden = false;
      container.textContent = `Attendance status: ${result.record.status === "present" ? "Present" : "Absent"}`;
    }
  }

  function renderCategoryBars(containerId, items, valueKey = "total") {
    const container = $(`#${containerId}`);
    container.replaceChildren();
    if (!items.length) {
      container.textContent = "No data available.";
      return;
    }
    const max = Math.max(1, ...items.map((item) => Number(item[valueKey]) || 0));
    items.forEach((item) => {
      const value = Number(item[valueKey]) || 0;
      const row = document.createElement("div");
      row.className = "category-bar";
      const label = document.createElement("span");
      label.textContent = item.tax_category || item.role;
      const track = document.createElement("i");
      track.style.width = `${Math.max(3, (value / max) * 100)}%`;
      track.style.display = "block";
      const amount = document.createElement("b");
      amount.textContent = `${formatNumber(value)} ETB`;
      row.append(label, track, amount);
      container.append(row);
    });
  }

  async function renderRoleActivity(containerId) {
    const container = $(`#${containerId}`);
    if (!container) return;
    try {
      const result = await apiRequest("/api/role/activity");
      container.replaceChildren();
      if (!result.activity.length) {
        const item = document.createElement("li");
        item.textContent = "No role activity recorded yet.";
        container.append(item);
        return;
      }
      result.activity.forEach((entry) => {
        const item = document.createElement("li");
        const time = document.createElement("time");
        time.dateTime = entry.created_at;
        time.textContent = formatDate(entry.created_at);
        item.append(time, document.createTextNode(
          `${entry.action.replaceAll("_", " ")} — ${entry.target_username}
           (${entry.actor_username || "former user"})`,
        ));
        container.append(item);
      });
    } catch (error) {
      showToast(error.message);
    }
  }

  function openTaxpayerIdCard(taxpayer, temporaryPassword) {
    modalTitle.textContent = "Taxpayer ID / License Card";
    const preview = document.createElement("iframe");
    preview.className = "issued-license-preview";
    preview.title = "Taxpayer license card front and back with QR code";
    preview.src = localizedDocumentUrl(
      `/api/taxpayers/${encodeURIComponent(taxpayer.id)}/license-card`,
    );
    const printButton = document.createElement("button");
    printButton.className = "btn";
    printButton.type = "button";
    printButton.textContent = "Print card";
    printButton.disabled = true;
    preview.addEventListener("load", () => {
      printButton.disabled = false;
    });
    printButton.addEventListener("click", () => {
      preview.contentWindow.focus();
      preview.contentWindow.print();
    });
    modalBody.replaceChildren(preview);
    if (temporaryPassword) {
      const passwordNotice = document.createElement("p");
      passwordNotice.className = "issued-card-password";
      const label = document.createElement("b");
      label.textContent = "Temporary password: ";
      passwordNotice.append(label, document.createTextNode(temporaryPassword));
      modalBody.append(passwordNotice);
    }
    modalBody.append(printButton);
    modal.classList.add("modal-wide", "on");
  }

  function openPaymentModal(taxpayer) {
    modalTitle.textContent = `Record payment — ${taxpayer.organization_name}`;
    modalBody.innerHTML = `
      <form id="paymentForm">
        <label>Tax category</label>
        <input name="taxCategory" required value="${taxpayer.tax_category}">
        <label>Amount (ETB)</label>
        <input name="amount" type="number" min="0.01" step="0.01" required>
        <label>Payment method</label>
        <select name="paymentMethod" required>
          <option value="Telebirr">Telebirr</option>
          <option value="M-PESA">M-PESA</option>
          <option value="CBE Birr">CBE Birr</option>
          <option value="Bank of Abyssinia">BOA</option>
          <option value="Awash Bank">Awash</option>
        </select>
        <p class="form-error" id="authError" role="alert" hidden></p>
        <button class="btn" type="submit">Record payment</button>
      </form>`;
    modal.classList.add("on");
    modalBody.dataset.paymentTaxpayerId = taxpayer.id;
  }

  let managerTaxConfiguration;

  function setSelectOptions(selector, items, placeholder, label = (item) => item.name) {
    const select = $(selector);
    if (!select) return;
    select.replaceChildren(new Option(placeholder, ""));
    items.forEach((item) => select.add(new Option(label(item), item.id)));
  }

  function addConfigCell(row, value) {
    const cell = document.createElement("td");
    cell.textContent = value === null || value === undefined ? "—" : String(value);
    row.append(cell);
    return cell;
  }

  function addConfigAction(cell, label, action, danger = false) {
    const button = document.createElement("button");
    button.className = danger ? "chip danger" : "chip";
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await action();
        await loadManagerTaxConfiguration();
      } catch (error) {
        showToast(error.message);
      } finally {
        button.disabled = false;
      }
    });
    cell.append(button);
  }

  async function changeTaxConfigStatus(url, payload, method = "POST") {
    if (
      method === "PATCH" &&
      payload.isActive === false &&
      !window.confirm("Remove this item from future registration and assessment choices? Existing records and history will be retained.")
    ) return;
    const reason = window.prompt("Enter the official reason for this configuration change:");
    if (!reason || !reason.trim()) return;
    await apiRequest(url, {
      method,
      body: JSON.stringify({ ...payload, reason: reason.trim() }),
    });
    showToast("Configuration updated and audit history recorded.");
  }

  async function renameTaxConfigItem(url, label) {
    const name = window.prompt(`Enter the new ${label} name:`);
    if (!name || !name.trim()) return;
    const reason = window.prompt("Enter the reason for this rename:");
    if (!reason || !reason.trim()) return;
    await apiRequest(url, {
      method: "PATCH",
      body: JSON.stringify({ name: name.trim(), reason: reason.trim() }),
    });
    showToast("Name updated and audit history recorded.");
  }

  function renderTaxConfiguration(data) {
    const kebeles = data.kebeles.filter((item) => item.is_active);
    const areas = data.businessAreas.filter((item) => item.is_active);
    const categories = data.taxCategories.filter((item) => item.is_active);
    const types = data.businessTypes.filter((item) => item.is_active);
    const conditions = data.businessConditions.filter((item) => item.is_active);

    setSelectOptions("#configAreaKebele", kebeles, "Select kebele");
    setSelectOptions("#incomeKebele", kebeles, "Select kebele");
    setSelectOptions("#incomeCondition", conditions, "Select condition");
    setSelectOptions("#configTypeCategory", categories, "Select category");
    setSelectOptions("#incomeCategory", categories, "Select category");
    setSelectOptions("#bracketCategory", categories, "Select category");
    setSelectOptions("#adjustmentCategory", categories, "All categories", (item) => item.name);
    setSelectOptions("#taxpayerKebele", kebeles, "Select kebele");
    setSelectOptions("#taxpayerBusinessCondition", conditions, "Select condition");
    setSelectOptions("#taxpayerCategory", categories, "Select category");

    const updateAreaOptions = (kebeleSelector, areaSelector) => {
      const kebeleId = $(kebeleSelector).value;
      setSelectOptions(
        areaSelector,
        areas.filter((area) => String(area.kebele_id) === kebeleId),
        "Select business area",
      );
    };
    updateAreaOptions("#incomeKebele", "#incomeArea");
    updateAreaOptions("#taxpayerKebele", "#taxpayerBusinessArea");
    const updateTypeOptions = (categorySelector, typeSelector) => {
      const categoryId = $(categorySelector).value;
      setSelectOptions(
        typeSelector,
        types.filter((type) => String(type.tax_category_id) === categoryId),
        "Select business type",
      );
    };
    updateTypeOptions("#incomeCategory", "#incomeBusinessType");
    updateTypeOptions("#taxpayerCategory", "#taxpayerBusinessType");

    const locationRows = $("#taxLocationRows");
    locationRows.replaceChildren();
    data.kebeles.forEach((kebele) => {
      const row = document.createElement("tr");
      addConfigCell(row, kebele.name);
      addConfigCell(row, "All business areas");
      addConfigCell(row, kebele.is_active ? "Active" : "Inactive");
      const actions = addConfigCell(row, "");
      addConfigAction(
        actions,
        kebele.is_active ? "Remove" : "Restore",
        () => changeTaxConfigStatus(
          `/api/manager/tax-config/kebeles/${kebele.id}`,
          { isActive: !kebele.is_active },
          "PATCH",
        ),
        kebele.is_active,
      );
      addConfigAction(actions, "Edit", () => renameTaxConfigItem(
        `/api/manager/tax-config/kebeles/${kebele.id}`,
        "kebele",
      ));
      locationRows.append(row);
      data.businessAreas
        .filter((area) => String(area.kebele_id) === String(kebele.id))
        .forEach((area) => {
          const areaRow = document.createElement("tr");
          addConfigCell(areaRow, kebele.name);
          addConfigCell(areaRow, area.name);
          addConfigCell(areaRow, area.is_active ? "Active" : "Inactive");
          const areaActions = addConfigCell(areaRow, "");
          addConfigAction(
            areaActions,
            area.is_active ? "Remove" : "Restore",
            () => changeTaxConfigStatus(
              `/api/manager/tax-config/business-areas/${area.id}`,
              { isActive: !area.is_active },
              "PATCH",
            ),
            area.is_active,
          );
          addConfigAction(areaActions, "Edit", () => renameTaxConfigItem(
            `/api/manager/tax-config/business-areas/${area.id}`,
            "business area",
          ));
          locationRows.append(areaRow);
        });
    });

    const categoryRows = $("#taxCategoryRows");
    categoryRows.replaceChildren();
    data.taxCategories.forEach((category) => {
      const row = document.createElement("tr");
      addConfigCell(row, category.name);
      addConfigCell(row, category.is_active ? "Active" : "Inactive");
      const actions = addConfigCell(row, "");
      addConfigAction(
        actions,
        category.is_active ? "Remove" : "Restore",
        () => changeTaxConfigStatus(
          `/api/manager/tax-config/categories/${category.id}`,
          { isActive: !category.is_active },
          "PATCH",
        ),
        category.is_active,
      );
      addConfigAction(actions, "Edit", () => renameTaxConfigItem(
        `/api/manager/tax-config/categories/${category.id}`,
        "category",
      ));
      categoryRows.append(row);
    });
    data.businessTypes.forEach((type) => {
      const row = document.createElement("tr");
      addConfigCell(row, `${type.tax_category_name} · ${type.name}`);
      addConfigCell(row, type.is_active ? "Active" : "Inactive");
      const actions = addConfigCell(row, "");
      addConfigAction(
        actions,
        type.is_active ? "Remove" : "Restore",
        () => changeTaxConfigStatus(
          `/api/manager/tax-config/business-types/${type.id}`,
          { isActive: !type.is_active },
          "PATCH",
        ),
        type.is_active,
      );
      addConfigAction(actions, "Edit", () => renameTaxConfigItem(
        `/api/manager/tax-config/business-types/${type.id}`,
        "business type",
      ));
      categoryRows.append(row);
    });

    const conditionRows = $("#businessConditionRows");
    conditionRows.replaceChildren();
    data.businessConditions.forEach((condition) => {
      const row = document.createElement("tr");
      addConfigCell(row, condition.name);
      addConfigCell(row, condition.is_active ? "Active" : "Inactive");
      const actions = addConfigCell(row, "");
      addConfigAction(
        actions,
        condition.is_active ? "Remove" : "Restore",
        () => changeTaxConfigStatus(
          `/api/manager/tax-config/business-conditions/${condition.id}`,
          { isActive: !condition.is_active },
          "PATCH",
        ),
        condition.is_active,
      );
      addConfigAction(actions, "Edit", () => renameTaxConfigItem(
        `/api/manager/tax-config/business-conditions/${condition.id}`,
        "business condition",
      ));
      conditionRows.append(row);
    });

    const incomeRows = $("#incomeStandardRows");
    incomeRows.replaceChildren();
    data.incomeStandards.forEach((standard) => {
      const row = document.createElement("tr");
      addConfigCell(row, `${standard.kebele_name} · ${standard.business_area_name} · ${standard.business_condition_name} · ${standard.tax_category_name} · ${standard.business_type_name}`);
      addConfigCell(row, `${formatNumber(standard.daily_income)} ETB`);
      addConfigCell(row, `${standard.effective_from} – ${standard.effective_to || "No end date"}`);
      addConfigCell(row, `${standard.approval_status}${standard.is_active ? "" : " · inactive"}`);
      addConfigCell(row, `${standard.assessment_count} assessments · ${standard.taxpayer_count} taxpayers · created by ${standard.created_by_username}${standard.approved_by_username ? ` · approved by ${standard.approved_by_username}` : ""}`);
      const actions = addConfigCell(row, "");
      if (standard.approval_status === "pending" && standard.is_active) {
        addConfigAction(actions, "Approve", () => changeTaxConfigStatus(
          `/api/manager/tax-config/income-standards/${standard.id}/approve`,
          {},
        ));
      }
      if (standard.is_active) {
        addConfigAction(actions, "Deactivate", () => changeTaxConfigStatus(
          `/api/manager/tax-config/income-standards/${standard.id}/deactivate`,
          {},
        ), true);
      }
      incomeRows.append(row);
    });

    const pendingRows = $("#pendingTaxAssessmentRows");
    pendingRows.replaceChildren();
    data.pendingAssessments.forEach((assessment) => {
      const row = document.createElement("tr");
      addConfigCell(row, assessment.organization_name);
      addConfigCell(row, assessment.tin_number);
      addConfigCell(row, assessment.tax_category_name || "—");
      addConfigCell(row, assessment.assessment_effective_date);
      addConfigCell(row, assessment.assessment_period);
      const actions = addConfigCell(row, "");
      if (assessment.can_assess) {
        addConfigAction(actions, "Create immutable assessment", () =>
          changeTaxConfigStatus(
            `/api/manager/tax-assessments/${assessment.id}/assess`,
            {},
          ));
      } else {
        actions.textContent = "No approved bracket set applies to this date";
      }
      pendingRows.append(row);
    });

    const bracketRows = $("#taxBracketRows");
    bracketRows.replaceChildren();
    data.taxBracketSets.forEach((set) => {
      const row = document.createElement("tr");
      addConfigCell(row, set.tax_category_name);
      addConfigCell(row, set.rule_reference);
      addConfigCell(row, `${set.effective_from} – ${set.effective_to || "No end date"}`);
      addConfigCell(row, `${set.approval_status}${set.is_active ? "" : " · inactive"}`);
      addConfigCell(row, `${set.assessment_count} assessments · created by ${set.created_by_username}${set.approved_by_username ? ` · approved by ${set.approved_by_username}` : ""}`);
      const actions = addConfigCell(row, "");
      if (set.approval_status === "pending" && set.is_active) {
        addConfigAction(actions, "Approve", () => changeTaxConfigStatus(
          `/api/manager/tax-config/tax-bracket-sets/${set.id}/approve`,
          {},
        ));
      }
      if (set.is_active) {
        addConfigAction(actions, "Deactivate", () => changeTaxConfigStatus(
          `/api/manager/tax-config/tax-bracket-sets/${set.id}/deactivate`,
          {},
        ), true);
      }
      bracketRows.append(row);
    });

    const adjustmentRows = $("#taxAdjustmentRows");
    adjustmentRows.replaceChildren();
    data.adjustmentRules.forEach((rule) => {
      const row = document.createElement("tr");
      addConfigCell(row, `${rule.name}${rule.tax_category_name ? ` · ${rule.tax_category_name}` : " · all categories"}`);
      addConfigCell(row, rule.adjustment_type);
      addConfigCell(row, rule.calculation_type === "percentage" ? `${rule.amount}%` : `${rule.amount} ETB`);
      addConfigCell(row, `${rule.approval_status}${rule.is_active ? "" : " · inactive"}`);
      const actions = addConfigCell(row, "");
      if (rule.approval_status === "pending" && rule.is_active) {
        addConfigAction(actions, "Approve", () => changeTaxConfigStatus(
          `/api/manager/tax-config/adjustment-rules/${rule.id}/approve`,
          {},
        ));
      }
      if (rule.is_active) {
        addConfigAction(actions, "Deactivate", () => changeTaxConfigStatus(
          `/api/manager/tax-config/adjustment-rules/${rule.id}/deactivate`,
          {},
        ), true);
      }
      adjustmentRows.append(row);
    });

    const auditRows = $("#configurationAuditRows");
    auditRows.replaceChildren();
    data.auditHistory.forEach((history) => {
      const row = document.createElement("tr");
      addConfigCell(row, formatDate(history.created_at));
      addConfigCell(row, history.staff_username || `Staff #${history.staff_user_id}`);
      addConfigCell(row, `${history.entity_type} #${history.entity_id}`);
      addConfigCell(row, history.action);
      addConfigCell(row, history.reason);
      auditRows.append(row);
    });
  }

  async function loadManagerTaxConfiguration() {
    managerTaxConfiguration = await apiRequest("/api/manager/tax-config");
    renderTaxConfiguration(managerTaxConfiguration);
  }

  let editingAnnouncementId = null;

  function announcementCategoryLabel(category) {
    const labels = {
      notice: "News · Notice",
      event: "News · Event",
      update: "News · Update",
      law: "Tax Law PDF",
      publication: "Tax Publication",
    };
    return labels[category] || "News";
  }

  function getAnnouncementImages(announcement) {
    const paths = Array.isArray(announcement?.image_paths)
      ? announcement.image_paths.filter((item) => typeof item === "string" && item.trim())
      : [];
    if (!paths.length && announcement?.image_path) {
      paths.push(announcement.image_path);
    }
    return paths;
  }

  function getAnnouncementDocuments(announcement) {
    const paths = Array.isArray(announcement?.document_paths)
      ? announcement.document_paths.filter((item) => typeof item === "string" && item.trim())
      : [];
    if (!paths.length && announcement?.document_path) {
      paths.push(announcement.document_path);
    }
    return paths;
  }

  function syncAnnouncementRemoveControls(existing = null) {
    const category = $("#announcementCategory").value;
    const removeImageWrap = $("#announcementRemoveImageWrap");
    const removeDocumentWrap = $("#announcementRemoveDocumentWrap");
    const removeImage = $("#announcementRemoveImage");
    const removeDocument = $("#announcementRemoveDocument");

    if (!existing) {
      removeImage.checked = false;
      removeDocument.checked = false;
      removeImageWrap.hidden = true;
      removeDocumentWrap.hidden = true;
      return;
    }

    const hasImages = getAnnouncementImages(existing).length > 0;
    removeImageWrap.hidden = !hasImages;
    if (!hasImages) removeImage.checked = false;

    const hasDocuments = getAnnouncementDocuments(existing).length > 0;
    const canRemoveDocument = hasDocuments && category !== "law";
    removeDocumentWrap.hidden = !canRemoveDocument;
    if (!canRemoveDocument) removeDocument.checked = false;
  }

  let editingAnnouncementItem = null;

  function resetAnnouncementForm() {
    editingAnnouncementId = null;
    editingAnnouncementItem = null;
    $("#announcementForm").reset();
    $("#announcementCategory").value = "notice";
    $("#announcementSubmitButton").textContent = "Publish";
    $("#cancelAnnouncementEdit").hidden = true;
    const status = $("#announcementFormStatus");
    status.hidden = true;
    status.textContent = "";
    syncAnnouncementRemoveControls(null);
  }

  function startAnnouncementEdit(announcement) {
    editingAnnouncementId = String(announcement.id);
    editingAnnouncementItem = announcement;
    $("#announcementCategory").value = announcement.category || "notice";
    $("#announcementTitle").value = announcement.title || "";
    $("#announcementBody").value = announcement.body || "";
    $("#announcementImage").value = "";
    $("#announcementDocument").value = "";
    $("#announcementRemoveImage").checked = false;
    $("#announcementRemoveDocument").checked = false;
    syncAnnouncementRemoveControls(announcement);

    const images = getAnnouncementImages(announcement);
    const documents = getAnnouncementDocuments(announcement);
    const attachments = [];
    if (images.length) {
      attachments.push(`${images.length} ${images.length === 1 ? "image" : "images"}`);
    }
    if (documents.length) {
      attachments.push(`${documents.length} ${documents.length === 1 ? "PDF" : "PDFs"}`);
    }
    const status = $("#announcementFormStatus");
    status.textContent = `Editing "${announcement.title}"${
      attachments.length ? ` (${attachments.join(", ")} attached)` : ""
    }.`;
    status.hidden = false;
    $("#announcementSubmitButton").textContent = "Update publication";
    $("#cancelAnnouncementEdit").hidden = false;
    $("#announcementForm").scrollIntoView({ behavior: "smooth", block: "nearest" });
    $("#announcementTitle").focus();
  }

  async function loadManagerAnnouncements() {
    const result = await apiRequest("/api/announcements");
    const approvedTitles = $("#approvedTaxLawTitles");
    approvedTitles.replaceChildren(
      ...result.approvedLegalSourceTitles.map((title) => {
        const option = document.createElement("option");
        option.value = title;
        return option;
      }),
    );
    const list = $("#managerAnnouncementList");
    list.replaceChildren();
    if (!result.announcements.length) {
      const item = document.createElement("li");
      item.textContent = "No news or publications have been published.";
      list.append(item);
      return;
    }
    result.announcements.forEach((announcement) => {
      const item = document.createElement("li");
      item.className = "manager-announcement-item";
      const info = document.createElement("div");
      info.className = "manager-announcement-meta";
      const badge = document.createElement("span");
      badge.className = "publication-badge";
      badge.textContent = announcementCategoryLabel(announcement.category);
      const title = document.createElement("strong");
      title.textContent = announcement.title;
      const dateText = document.createTextNode(
        ` · ${formatDate(announcement.updated_at || announcement.created_at)}`,
      );
      info.append(badge, document.createTextNode(" "), title, dateText);

      const images = getAnnouncementImages(announcement);
      const documents = getAnnouncementDocuments(announcement);
      if (images.length) {
        info.append(
          document.createTextNode(
            ` · ${images.length} ${images.length === 1 ? "image" : "images"}`,
          ),
        );
      }
      documents.forEach((docPath, index) => {
        const pdfLink = document.createElement("a");
        pdfLink.href = docPath;
        pdfLink.target = "_blank";
        pdfLink.rel = "noopener noreferrer";
        pdfLink.textContent =
          documents.length === 1 ? "Open PDF" : `PDF ${index + 1}`;
        info.append(document.createTextNode(" · "), pdfLink);
      });

      const actions = document.createElement("div");
      actions.className = "manager-announcement-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "chip";
      edit.textContent = "Edit";
      edit.addEventListener("click", () => startAnnouncementEdit(announcement));

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "chip danger";
      remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        remove.disabled = true;
        try {
          await apiRequest(
            `/api/manager/announcements/${encodeURIComponent(announcement.id)}`,
            { method: "DELETE" },
          );
          if (editingAnnouncementId === String(announcement.id)) {
            resetAnnouncementForm();
          }
          await Promise.all([loadManagerAnnouncements(), loadPublicAnnouncements()]);
          showToast("Publication deleted.");
        } catch (error) {
          showToast(error.message);
          remove.disabled = false;
        }
      });
      actions.append(edit, remove);
      item.append(info, actions);
      list.append(item);
    });
  }

  function renderManagerTaxCollectionConfig(data) {
    const configuration = data.configuration;
    $("#managerTaxCollectionPeriod").value =
      configuration?.period || data.period || "annual";
    $("#managerTaxCollectionStartDate").value =
      configuration?.startDate || "";
    $("#managerTaxCollectionEndDate").value =
      configuration?.endDate || "";
    $("#managerTaxPenaltyGraceDays").value =
      configuration ? String(configuration.graceDays) : "";
    $("#managerTaxPenaltyDailyRate").value =
      configuration ? String(configuration.dailyPenaltyRatePercent) : "";
    $("#managerTaxPenaltyCap").value =
      configuration ? String(configuration.penaltyCapAmount) : "";

    const statusMessages = {
      unconfigured: "Collection settings are not configured.",
      disabled: "Collection is disabled by the manager.",
      scheduled: "Collection is scheduled to open.",
      open: "Collection is open.",
      overdue:
        "The collection deadline has passed. Outstanding amounts remain payable; late penalties apply after the grace period.",
    };
    $("#managerTaxCollectionStatus").textContent =
      statusMessages[data.status] || statusMessages.unconfigured;
  }

  async function loadManagerTaxCollectionConfig() {
    const data = await apiRequest("/api/manager/tax-collection-config");
    renderManagerTaxCollectionConfig(data);
  }

  async function loadManagerDashboard() {
    const data = await apiRequest("/api/role/dashboard");
    await renderRoleActivity("managerActivityList");
    try {
      await loadManagerTaxCollectionConfig();
    } catch (error) {
      showToast(error.message);
    }
    try {
      const attendance = await apiRequest("/api/attendance/active");
      const attendanceList = $("#managerAttendance");
      attendanceList.replaceChildren();
      if (!attendance.session) {
        attendanceList.textContent = "No active attendance request.";
      } else {
        attendance.records.forEach((record) => {
          const row = document.createElement("div");
          row.className = "attendance-person";
          row.innerHTML =
            `<span>${record.full_name || record.username} · ${roleLabel(record.role)}</span><strong>${record.status}</strong>`;
          attendanceList.append(row);
        });
      }
    } catch (error) {
      showToast(error.message);
    }
    const staffList = $("#managerStaffList");
    staffList.replaceChildren();
    data.staffByRole.forEach((item) => {
      const row = document.createElement("li");
      row.textContent = `${roleLabel(item.role)}: ${item.count}`;
      staffList.append(row);
    });
    $("#managerDailyReports").innerHTML =
      `<div class="attendance-person"><span>Registered taxpayers</span><strong>${data.collectionsToday.taxpayers}</strong></div>`;
    renderCategoryBars("managerCategoryChart", [
      { role: "Present", total: data.latestAttendance.present },
      { role: "Absent", total: data.latestAttendance.absent },
      { role: "Pending", total: data.latestAttendance.pending },
    ]);
    await loadManagerAnnouncements();
  }

  const INSTITUTION_LOGOS = Object.freeze({
    "berhan-bank": "/assets/images/brihan.jpg",
    "awash-bank": "/assets/images/awash.jpg",
    cbe: "/assets/images/cbe.jpg",
    "bank-of-abyssinia": "/assets/images/absinya.jpg",
    telebirr: "/assets/images/telebirr.jpg",
    "cbe-birr": "/assets/images/cbebirr.jpg",
    "mpesa-ethiopia": "/assets/images/m-pesa.jpg",
  });

  function createInstitutionMark(name, providerId) {
    const logoPath = INSTITUTION_LOGOS[providerId];
    if (logoPath) {
      const logo = document.createElement("img");
      logo.className = "institution-mark institution-logo";
      logo.src = logoPath;
      logo.alt = `${name} logo`;
      logo.loading = "lazy";
      logo.decoding = "async";
      return logo;
    }

    const mark = document.createElement("span");
    const initials = name
      .replace(/\s*\([^)]*\)/g, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase();
    mark.className = "institution-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = initials;
    return mark;
  }

  const FINANCE_BANK_ACCOUNT_PROVIDERS = [
    { providerId: "berhan-bank", name: "Berhan Bank", type: "bank" },
    { providerId: "awash-bank", name: "Awash Bank", type: "bank" },
    {
      providerId: "cbe",
      name: "Commercial Bank of Ethiopia (CBE)",
      type: "bank",
    },
    {
      providerId: "bank-of-abyssinia",
      name: "Bank of Abyssinia",
      type: "bank",
    },
    { providerId: "telebirr", name: "Telebirr", type: "wallet" },
    { providerId: "cbe-birr", name: "CBE Birr", type: "wallet" },
    { providerId: "mpesa-ethiopia", name: "M-Pesa Ethiopia", type: "wallet" },
  ];

  function renderFinanceBankAccountForm(accounts) {
    const list = $("#financeBankAccounts");
    list.replaceChildren();
    accounts.forEach((account) => {
      const card = document.createElement("section");
      card.className = "bank-account-config-card";
      card.dataset.providerId = account.providerId;

      const heading = document.createElement("div");
      heading.className = "bank-account-config-heading";
      heading.append(
        createInstitutionMark(account.name, account.providerId),
      );
      const name = document.createElement("strong");
      name.textContent = account.name;
      heading.append(name);

      const fields = document.createElement("div");
      fields.className = "bank-account-config-fields";
      const accountNameLabel = document.createElement("label");
      accountNameLabel.htmlFor = `bank-account-name-${account.providerId}`;
      accountNameLabel.textContent = translateText("Account owner name");
      const accountNameInput = document.createElement("input");
      accountNameInput.type = "text";
      accountNameInput.id = accountNameLabel.htmlFor;
      accountNameInput.maxLength = 120;
      accountNameInput.autocomplete = "organization";
      accountNameInput.dataset.accountName = "";
      accountNameInput.value = account.accountName || "";
      const accountNumberLabel = document.createElement("label");
      accountNumberLabel.htmlFor = `bank-account-number-${account.providerId}`;
      accountNumberLabel.textContent = translateText(
        "Bank or wallet account number",
      );
      const accountNumberInput = document.createElement("input");
      accountNumberInput.type = "text";
      accountNumberInput.id = accountNumberLabel.htmlFor;
      accountNumberInput.maxLength = 40;
      accountNumberInput.autocomplete = "off";
      accountNumberInput.dataset.accountNumber = "";
      accountNumberInput.value = account.accountNumber || "";
      fields.append(
        accountNameLabel,
        accountNameInput,
        accountNumberLabel,
        accountNumberInput,
      );
      card.append(heading, fields);
      list.append(card);
    });
  }

  function renderTaxpayerBankAccounts(accounts) {
    const list = $("#taxpayerBankAccounts");
    list.replaceChildren();
    if (!accounts.length) {
      const empty = document.createElement("p");
      empty.className = "payment-config-notice";
      empty.textContent = "Finance has not configured any bank or wallet accounts.";
      list.append(empty);
      return;
    }

    accounts.forEach((account, index) => {
      const option = document.createElement("label");
      option.className = "taxpayer-bank-account-option";
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "providerId";
      radio.value = account.id;
      radio.required = true;
      radio.checked = index === 0;
      const details = document.createElement("span");
      details.className = "taxpayer-bank-account-details";
      const institution = document.createElement("strong");
      institution.textContent = account.name;
      const accountName = document.createElement("span");
      accountName.textContent = account.accountName;
      const accountNumber = document.createElement("small");
      accountNumber.textContent = account.accountNumber;
      details.append(institution, accountName, accountNumber);
      option.append(
        radio,
        createInstitutionMark(account.name, account.id),
        details,
      );
      list.append(option);
    });
  }

  function renderTaxpayerTransferReview(result) {
    const notice = $("#taxpayerTransferReviewNotice");
    const title = $("#taxpayerTransferReviewTitle");
    const message = $("#taxpayerTransferReviewMessage");
    const transfer = result.bankTransfers?.[0];
    if (!transfer) {
      notice.hidden = true;
      return;
    }

    notice.hidden = false;
    notice.className = `transfer-review-notice is-${transfer.status}`;
    if (transfer.status === "pending") {
      title.textContent = translateText("Under review");
      message.textContent = translateText(
        `Your ${transfer.institution_name} transfer of ${formatNumber(transfer.amount)} ETB is being checked by Finance. Reference: ${transfer.transfer_reference}.`,
      );
    } else if (transfer.status === "rejected") {
      title.textContent = translateText("Transfer not approved");
      message.textContent = `${translateText("Finance could not verify this transfer. Reason:")} ${transfer.review_note || translateText("Please contact Finance for details.")} ${translateText("You may submit a new transfer with a valid reference and receipt image.")}`;
    } else {
      title.textContent = translateText("Payment approved");
      const remainingBalance = Number(
        result.calculation?.outstandingBalance ?? 0,
      );
      message.textContent =
        remainingBalance <= 0
          ? translateText("Finance approved your transfer and your current assessed balance is fully paid. Your tax clearance certificate is ready below.")
          : translateText(
              `Finance approved your transfer. Your remaining assessed balance is ${formatNumber(remainingBalance)} ETB.`,
            );
    }
  }

  function updateTaxpayerManualTransferAvailability(result) {
    const assessmentId = result.assessment?.id;
    const hasPendingPayment = (result.paymentIntents || []).some(
      (intent) =>
        intent.status === "pending" &&
        String(intent.assessment_id) === String(assessmentId),
    );
    const hasPendingTransfer = (result.bankTransfers || []).some(
      (transfer) =>
        transfer.status === "pending" &&
        String(transfer.assessment_id) === String(assessmentId),
    );
    taxpayerManualTransferAvailable =
      taxpayerHasBankAccounts && !hasPendingPayment && !hasPendingTransfer;
  }

  function updateTaxpayerClearanceCertificate(result) {
    const isFullyPaid =
      result.assessment?.assessment_status === "assessed" &&
      result.calculation &&
      Number(result.calculation.outstandingBalance) <= 0;
    $("#taxpayerClearanceCertificate").hidden = !isFullyPaid;
  }

  async function reviewBankTransfer(submission, action, reviewNote = "") {
    const response = await apiRequest(
      `/api/finance/bank-transfers/${encodeURIComponent(submission.id)}/review`,
      {
        method: "POST",
        body: JSON.stringify({ action, reviewNote }),
      },
    );
    showToast(translateText(
      response.status === "approved"
        ? response.clearanceCertificateAvailable
          ? "Transfer approved, payment recorded, and tax clearance certificate is ready for the taxpayer."
          : `Transfer approved and payment recorded. Remaining balance: ${formatNumber(response.remainingBalance)} ETB.`
        : "Transfer rejected. The taxpayer will see the reason.",
    ));
    try {
      await loadFinanceDashboard();
    } catch (error) {
      showToast(`The review was saved, but the dashboard could not refresh: ${error.message}`);
    }
  }

  function renderFinanceBankTransferReviews(submissions) {
    const rows = $("#financeBankTransferRows");
    rows.replaceChildren();
    if (!submissions.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 9;
      cell.textContent = "No bank transfers are awaiting review.";
      row.append(cell);
      rows.append(row);
      return;
    }

    submissions.forEach((submission) => {
      const row = document.createElement("tr");
      [
        submission.organization_name,
        submission.tin_number,
        submission.institution_name,
        `${submission.account_name_snapshot} · ${submission.account_number_snapshot}`,
        `${formatNumber(submission.amount)} ETB`,
        submission.transfer_reference,
      ].forEach((value) => {
        const cell = document.createElement("td");
        cell.textContent = value || "";
        row.append(cell);
      });
      const proofCell = document.createElement("td");
      if (submission.proof_content_type) {
        const proofLink = document.createElement("a");
        proofLink.className = "chip";
        proofLink.href =
          `/api/finance/bank-transfers/${encodeURIComponent(submission.id)}/proof`;
        proofLink.target = "_blank";
        proofLink.rel = "noopener noreferrer";
        proofLink.textContent = translateText("View image");
        proofCell.append(proofLink);
      } else {
        proofCell.textContent = translateText("No image");
      }
      row.append(proofCell);
      const submittedCell = document.createElement("td");
      submittedCell.textContent = formatDate(submission.created_at);
      row.append(submittedCell);

      const actions = document.createElement("td");
      const approve = document.createElement("button");
      approve.className = "chip";
      approve.type = "button";
      approve.textContent = translateText("Approve");
      approve.addEventListener("click", async () => {
        approve.disabled = true;
        try {
          await reviewBankTransfer(submission, "approve");
        } catch (error) {
          showToast(translateText(error.message));
          approve.disabled = false;
        }
      });
      const reject = document.createElement("button");
      reject.className = "chip danger";
      reject.type = "button";
      reject.textContent = translateText("Reject");
      reject.addEventListener("click", async () => {
        const form = document.createElement("form");
        form.className = "transfer-rejection-form";
        const label = document.createElement("label");
        label.textContent = translateText("Reason shown to the taxpayer");
        const reason = document.createElement("textarea");
        reason.required = true;
        reason.maxLength = 500;
        reason.rows = 3;
        reason.placeholder = translateText(
          "Explain clearly what could not be verified.",
        );
        label.append(reason);
        const confirm = document.createElement("button");
        confirm.className = "chip danger";
        confirm.type = "submit";
        confirm.textContent = translateText("Send rejection");
        const cancel = document.createElement("button");
        cancel.className = "chip";
        cancel.type = "button";
        cancel.textContent = translateText("Cancel");
        cancel.addEventListener("click", () => {
          actions.replaceChildren(approve, reject);
        });
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          confirm.disabled = true;
          try {
            await reviewBankTransfer(submission, "reject", reason.value);
          } catch (error) {
            showToast(translateText(error.message));
            confirm.disabled = false;
          }
        });
        form.append(label, confirm, cancel);
        actions.replaceChildren(form);
        reason.focus();
      });
      actions.append(approve, reject);
      row.append(actions);
      rows.append(row);
    });
  }

  async function loadFinanceDashboard() {
    const bankAccountConfigPromise = apiRequest("/api/finance/bank-accounts")
      .then((bankAccountConfig) => {
        renderFinanceBankAccountForm(bankAccountConfig.accounts);
        const configuredAccountCount = bankAccountConfig.accounts.filter(
          (account) => account.accountNumber,
        ).length;
        $("#financePaymentAccountStatus").textContent = configuredAccountCount
          ? translateText("Bank or wallet accounts configured.")
          : translateText("No bank or wallet accounts configured.");
      })
      .catch((error) => {
        $("#financePaymentAccountStatus").textContent =
          `${translateText("Unable to load bank account settings:")} ${error.message}`;
        showToast(translateText(error.message));
      });
    const [data, transferReviews] = await Promise.all([
      apiRequest("/api/role/dashboard"),
      apiRequest("/api/finance/bank-transfers"),
    ]);
    await bankAccountConfigPromise;
    renderFinanceBankTransferReviews(transferReviews.submissions);
    await renderRoleActivity("financeActivityList");
    $("#financeTotal").textContent =
      `${formatNumber(data.summary.total)} ETB`;
    $("#financePayments").textContent = data.summary.payments;
    $("#financeTaxpayers").textContent = data.taxpayers.length;
    $("#financeUnpaid").textContent =
      data.taxpayers.filter((item) => Number(item.paid) <= 0).length;
    const rows = $("#financeTaxpayerRows");
    rows.replaceChildren();
    data.taxpayers.forEach((taxpayer) => {
      const row = document.createElement("tr");
      row.innerHTML =
        `<td>${taxpayer.organization_name}</td><td>${taxpayer.tin_number}</td>
         <td>${taxpayer.tax_category}</td><td>${formatNumber(taxpayer.paid)} ETB</td>
         <td><button class="chip" type="button">Record payment</button></td>`;
      row.querySelector("button").addEventListener("click", () => {
        openPaymentModal(taxpayer);
      });
      rows.append(row);
    });
    renderCategoryBars("financeCategoryChart", data.categories);
    await loadAttendancePrompt("financeAttendance");
  }

  let registrationOptions = null;
  let editAssessmentPreviewRequest = 0;
  let currentRegistrarEdit = null;
  let originalEditClassification = null;
  const BUSINESS_AREA_ORDER = [
    "Main Market",
    "Main Roadside",
    "Inner Market",
    "City Center",
    "Residential Area",
    "Peripheral Area",
  ];
  const BUSINESS_TYPE_ORDER = [
    "Grocery Shop",
    "Clothing Shop",
    "Shoe Shop",
    "Electronics Shop",
    "Building Materials Shop",
    "Hardware Shop",
    "Wholesale Shop",
    "Retail Shop",
    "Cosmetics Shop",
    "Stationery Shop",
    "Restaurant",
    "Café",
    "Bar",
    "Hotel",
    "Bakery",
    "Barber Shop",
    "Beauty Salon",
    "Tailoring Shop",
    "Garage",
    "Car Wash",
    "Internet Café",
    "Pharmacy",
    "Clinic",
    "Printing Service",
    "Transport Service",
    "Furniture Production",
    "Metal Workshop",
    "Food Processing",
    "Garment Production",
  ];

  function updateRegistrationAreas(
    kebeleSelector = "#taxpayerKebele",
    areaSelector = "#taxpayerBusinessArea",
  ) {
    if (!registrationOptions) return;
    const kebeleId = $(kebeleSelector).value;
    const areaSelect = $(areaSelector);
    const previousAreaName = areaSelect.selectedOptions[0]?.textContent;
    if (!kebeleId) {
      setSelectOptions(
        areaSelector,
        BUSINESS_AREA_ORDER.map((name) => ({ id: name, name })),
        "Select business area",
      );
      if (BUSINESS_AREA_ORDER.includes(previousAreaName)) {
        areaSelect.value = previousAreaName;
      }
      return;
    }
    const areaOrder = new Map(BUSINESS_AREA_ORDER.map((name, index) => [name, index]));
    const areas = registrationOptions.businessAreas
      .filter((area) => String(area.kebele_id) === kebeleId)
      .sort((left, right) =>
        (areaOrder.get(left.name) ?? BUSINESS_AREA_ORDER.length)
          - (areaOrder.get(right.name) ?? BUSINESS_AREA_ORDER.length)
        || left.name.localeCompare(right.name));
    setSelectOptions(
      areaSelector,
      areas,
      "Select business area",
    );
    const selectedArea = areas.find((area) => area.name === previousAreaName);
    if (selectedArea) {
      areaSelect.value = String(selectedArea.id);
    }
  }

  function updateRegistrationBusinessTypes(typeSelector = "#taxpayerBusinessType") {
    if (!registrationOptions) return;
    const typeOrder = new Map(BUSINESS_TYPE_ORDER.map((name, index) => [name, index]));
    const businessTypes = [...registrationOptions.businessTypes].sort((left, right) =>
      (typeOrder.get(left.name) ?? BUSINESS_TYPE_ORDER.length)
        - (typeOrder.get(right.name) ?? BUSINESS_TYPE_ORDER.length)
      || left.name.localeCompare(right.name));
    setSelectOptions(
      typeSelector,
      businessTypes,
      "Select business type",
    );
  }

  function syncRegistrationCategory(categorySelector, typeSelector) {
    if (!registrationOptions) return;
    const selectedType = registrationOptions.businessTypes.find(
      (type) => String(type.id) === $(typeSelector).value,
    );
    if (selectedType) {
      $(categorySelector).value = String(selectedType.tax_category_id);
    }
  }

  function clearMismatchedRegistrationType(categorySelector, typeSelector) {
    if (!registrationOptions) return;
    const selectedType = registrationOptions.businessTypes.find(
      (type) => String(type.id) === $(typeSelector).value,
    );
    if (selectedType && String(selectedType.tax_category_id) !== $(categorySelector).value) {
      $(typeSelector).value = "";
    }
  }

  function selectCurrentOption(selector, id, label) {
    const select = $(selector);
    const value = String(id || "");
    if (!value) return;
    if (![...select.options].some((option) => option.value === value)) {
      select.add(new Option(`${label || "Current selection"} (inactive)`, value));
    }
    select.value = value;
  }

  function editClassificationValues() {
    return {
      kebeleId: $("#editKebele").value,
      businessAreaId: $("#editBusinessArea").value,
      businessConditionId: $("#editBusinessCondition").value,
      taxCategoryId: $("#editCategory").value,
      businessTypeId: $("#editBusinessType").value,
    };
  }

  function editClassificationChanged() {
    if (!originalEditClassification) return false;
    return Object.entries(editClassificationValues()).some(
      ([field, value]) => value !== originalEditClassification[field],
    );
  }

  function updateRegistrarEditSaveButton() {
    const review = $("#registrarEditAssessmentReviewed");
    const submit = $("#registrarEditForm").querySelector('button[type="submit"]');
    submit.disabled = review.required && (review.disabled || !review.checked);
  }

  async function refreshEditDailyIncomePreview() {
    const requestId = ++editAssessmentPreviewRequest;
    const reviewPanel = $("#registrarEditAssessmentReview");
    const review = $("#registrarEditAssessmentReviewed");
    const message = $("#registrarEditAssessmentMessage");
    const submit = $("#registrarEditForm").querySelector('button[type="submit"]');
    const classificationChanged = editClassificationChanged();
    submit.textContent = classificationChanged
      ? "Save and apply reassessment"
      : "Save taxpayer changes";
    review.checked = false;
    review.disabled = true;
    review.required = classificationChanged;
    $("#registrarEditAssessmentStandardId").value = "";
    $("#registrarEditAssessmentStandardVersion").value = "";
    submit.disabled = classificationChanged;
    if (!classificationChanged) {
      reviewPanel.hidden = true;
      return;
    }
    reviewPanel.hidden = false;

    const criteria = editClassificationValues();
    if (Object.values(criteria).some((value) => !value)) {
      message.textContent =
        "Complete all classification fields to preview the approved daily-income assessment.";
      return;
    }
    message.textContent = "Looking up the approved daily-income rule…";
    try {
      const result = await apiRequest("/api/taxpayer-registration/daily-income-preview", {
        method: "POST",
        body: JSON.stringify(criteria),
      });
      if (
        requestId !== editAssessmentPreviewRequest ||
        !currentRegistrarEdit
      ) return;
      $("#registrarEditAssessmentStandardId").value =
        String(result.assessmentStandardId);
      $("#registrarEditAssessmentStandardVersion").value =
        String(result.version);
      message.textContent =
        `Current daily income: ${formatNumber(currentRegistrarEdit.daily_income || 0)} ETB. New daily income: ${formatNumber(result.dailyIncome)} ETB under ${result.ruleReference}, effective ${result.effectiveFrom}${result.effectiveTo ? ` to ${result.effectiveTo}` : ""}.`;
      review.disabled = false;
      updateRegistrarEditSaveButton();
    } catch (error) {
      if (requestId !== editAssessmentPreviewRequest) return;
      message.textContent = error.message;
    }
  }

  function openRegistrarEditForm(taxpayer) {
    currentRegistrarEdit = taxpayer;
    originalEditClassification = {
      kebeleId: String(taxpayer.kebele_id || ""),
      businessAreaId: String(taxpayer.business_area_id || ""),
      businessConditionId: String(taxpayer.business_condition_id || ""),
      taxCategoryId: String(taxpayer.tax_category_id || ""),
      businessTypeId: String(taxpayer.business_type_id || ""),
    };
    const form = $("#registrarEditForm");
    form.reset();
    $("#editOrganizationName").value = taxpayer.organization_name || "";
    $("#editOwnerName").value = taxpayer.owner_name || "";
    $("#editNationality").value = taxpayer.nationality || "";
    $("#editTinNumber").value = taxpayer.tin_number || "";
    $("#editFaydaNumber").value = taxpayer.fayda_number || "";
    $("#editPhone").value = taxpayer.phone || "";
    $("#editAddress").value = taxpayer.address || "";
    setSelectOptions("#editKebele", registrationOptions.kebeles, "Select kebele");
    setSelectOptions(
      "#editBusinessCondition",
      registrationOptions.businessConditions,
      "Select condition",
    );
    setSelectOptions("#editCategory", registrationOptions.taxCategories, "Select category");
    $("#editKebele").value = originalEditClassification.kebeleId;
    updateRegistrationAreas("#editKebele", "#editBusinessArea");
    selectCurrentOption("#editKebele", taxpayer.kebele_id, taxpayer.kebele_name);
    selectCurrentOption(
      "#editBusinessArea",
      taxpayer.business_area_id,
      taxpayer.business_area_name,
    );
    selectCurrentOption(
      "#editBusinessCondition",
      taxpayer.business_condition_id,
      taxpayer.business_condition_name,
    );
    $("#editBusinessCondition").value = originalEditClassification.businessConditionId;
    $("#editCategory").value = originalEditClassification.taxCategoryId;
    updateRegistrationBusinessTypes("#editBusinessType");
    selectCurrentOption(
      "#editCategory",
      taxpayer.tax_category_id,
      taxpayer.tax_category_name || taxpayer.tax_category,
    );
    selectCurrentOption(
      "#editBusinessType",
      taxpayer.business_type_id,
      taxpayer.business_type_name,
    );
    $("#editBusinessType").value = originalEditClassification.businessTypeId;
    $("#registrarEditAssessmentReview").hidden = true;
    $("#registrarEditAssessmentMessage").textContent = "";
    const documentList = $("#registrarEditCurrentDocuments");
    documentList.replaceChildren();
    [
      ["Photo", taxpayer.photo_path],
      ["TIN document", taxpayer.tin_document_path],
      ["Fayda document", taxpayer.fayda_document_path],
      ["Kebele / landlord document", taxpayer.kebele_document_path],
      ["Organization form", taxpayer.organization_document_path],
    ].forEach(([label, path]) => {
      if (!path) return;
      const link = document.createElement("a");
      link.href = path;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = `Current ${label}`;
      documentList.append(link);
    });
    if (!documentList.childElementCount) {
      documentList.textContent = "No registration documents currently on file.";
    }
    $("#registrarEditPanel").hidden = false;
    $("#registrarEditPanel").scrollIntoView({ behavior: "smooth", block: "start" });
    refreshEditDailyIncomePreview();
  }

  async function loadRegistrarDashboard() {
    const roleData = await apiRequest("/api/role/dashboard");
    await renderRoleActivity("registrarActivityList");
    $("#registrarTotal").textContent = roleData.summary.total;
    $("#registrarActive").textContent = roleData.summary.active;
    $("#registrarInactive").textContent = roleData.summary.inactive;
    const taxpayerData = await apiRequest("/api/taxpayers");
    $("#registrarEditPanel").hidden = true;
    currentRegistrarEdit = null;
    originalEditClassification = null;
    const today = new Date().toISOString().slice(0, 10);
    $("#registrarToday").textContent =
      taxpayerData.taxpayers.filter((item) => item.created_at?.slice(0, 10) === today).length;
    registrationOptions = await apiRequest("/api/taxpayer-registration/options");
    setSelectOptions("#taxpayerKebele", registrationOptions.kebeles, "Select kebele");
    setSelectOptions(
      "#taxpayerBusinessCondition",
      registrationOptions.businessConditions,
      "Select condition",
    );
    setSelectOptions("#taxpayerCategory", registrationOptions.taxCategories, "Select category");
    updateRegistrationAreas();
    updateRegistrationBusinessTypes();
    const rows = $("#registrarTaxpayerRows");
    rows.replaceChildren();
    taxpayerData.taxpayers.forEach((taxpayer) => {
      const row = document.createElement("tr");
      const documents = [
        taxpayer.tin_document_path,
        taxpayer.fayda_document_path,
        taxpayer.kebele_document_path,
        taxpayer.organization_document_path,
      ].filter(Boolean).length;
      [
        taxpayer.organization_name,
        taxpayer.owner_name,
        taxpayer.tin_number,
        taxpayer.tax_category,
        taxpayer.status,
        `${documents}/4`,
      ].forEach((value) => {
        const cell = document.createElement("td");
        cell.textContent = value || "—";
        row.append(cell);
      });
      const cardCell = document.createElement("td");
      const cardButton = document.createElement("button");
      cardButton.className = "chip";
      cardButton.type = "button";
      cardButton.textContent = "View card";
      cardButton.addEventListener("click", () => {
        window.open(
          localizedDocumentUrl(
            `/api/taxpayers/${encodeURIComponent(taxpayer.id)}/license-card`,
          ),
          "_blank",
          "noopener,noreferrer",
        );
      });
      cardCell.append(cardButton);
      row.append(cardCell);
      const actionsCell = document.createElement("td");
      const editButton = document.createElement("button");
      editButton.className = "chip";
      editButton.type = "button";
      editButton.textContent = "Edit";
      editButton.addEventListener("click", () => openRegistrarEditForm(taxpayer));
      actionsCell.append(editButton);
      const resetPasswordButton = document.createElement("button");
      resetPasswordButton.className = "chip";
      resetPasswordButton.type = "button";
      resetPasswordButton.textContent = "Reset password";
      resetPasswordButton.addEventListener("click", () =>
        resetTaxpayerPassword(taxpayer),
      );
      actionsCell.append(resetPasswordButton);
      row.append(actionsCell);
      rows.append(row);
    });
    await loadAttendancePrompt("registrarAttendance");
  }

  let selectedAssessmentTin = "";

  function appendTaxpayerDetail(container, label, value) {
    const item = document.createElement("p");
    const name = document.createElement("strong");
    name.textContent = `${label}: `;
    item.append(name, document.createTextNode(value || "—"));
    container.append(item);
  }

  async function loadTaxAssessmentTaxpayer(tin) {
    const result = await apiRequest(
      `/api/tax-assessment/taxpayers/${encodeURIComponent(tin)}`,
    );
    const { taxpayer } = result;
    selectedAssessmentTin = taxpayer.tin_number;
    const details = $("#taxAssessmentTaxpayer");
    details.replaceChildren();
    const photo = document.createElement("div");
    photo.className = "taxpayer-photo";
    if (taxpayer.photo_path) {
      const image = document.createElement("img");
      image.src = taxpayer.photo_path;
      image.alt = "Taxpayer profile";
      photo.append(image);
    } else {
      photo.textContent = "No photo";
    }
    details.append(photo);
    [
      ["Business / organization", taxpayer.organization_name],
      ["Owner", taxpayer.owner_name],
      ["TIN", taxpayer.tin_number],
      ["Fayda number", taxpayer.fayda_number],
      ["License number", taxpayer.license_number],
      ["Status", taxpayer.status],
      ["Phone", taxpayer.phone],
      ["Address", taxpayer.address],
      ["Kebele", taxpayer.kebele_name || taxpayer.kebele],
      ["Business center", taxpayer.business_area_name],
      ["Business condition", taxpayer.business_condition_name],
      ["Tax category", taxpayer.tax_category_name || taxpayer.tax_category],
      ["Business type", taxpayer.business_type_name],
      ["Current daily income", taxpayer.daily_income === null
        ? "Not assigned"
        : `${formatNumber(taxpayer.daily_income)} ETB`],
      ["Ethiopian Tax Rule Document", taxpayer.daily_income_rule_document],
      ["Official Constitutional / Tax-Law Reference", taxpayer.daily_income_official_reference],
      ["Income assigned at", taxpayer.daily_income_assigned_at
        ? formatDate(taxpayer.daily_income_assigned_at)
        : "—"],
    ].forEach(([label, value]) => appendTaxpayerDetail(details, label, value));
    $("#taxAssessmentDailyIncome").value = taxpayer.daily_income === null
      ? ""
      : Number(taxpayer.daily_income).toFixed(2);
    $("#taxAssessmentRuleDocument").value =
      taxpayer.daily_income_rule_document || "";
    $("#taxAssessmentOfficialReference").value =
      taxpayer.daily_income_official_reference || "";

    const documents = document.createElement("div");
    const documentHeading = document.createElement("h3");
    documentHeading.textContent = "Registration documents";
    documents.append(documentHeading);
    [
      ["Profile photo", taxpayer.photo_path],
      ["TIN document", taxpayer.tin_document_path],
      ["Fayda document", taxpayer.fayda_document_path],
      ["Kebele / landlord document", taxpayer.kebele_document_path],
      ["Organization document", taxpayer.organization_document_path],
    ].forEach(([label, href]) => {
      if (!href) return;
      const link = document.createElement("a");
      link.href = href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = label;
      documents.append(link, document.createTextNode(" "));
    });
    details.append(documents);

    const assessments = $("#taxAssessmentRows");
    assessments.replaceChildren();
    if (!result.assessments.length) {
      const row = document.createElement("tr");
      row.innerHTML = "<td colspan=\"8\">No assessment history.</td>";
      assessments.append(row);
    } else {
      result.assessments.forEach((assessment, index) => {
        const row = document.createElement("tr");
        const total = assessment.total_tax_payable === null
          ? null
          : Number(assessment.total_tax_payable);
        const paid = index === 0
          ? result.currentAmountPaid
          : Number(assessment.amount_paid);
        const balance = index === 0
          ? result.currentBalance
          : total === null
            ? null
            : Math.max(0, total - paid);
        const ruleSnapshot = assessment.calculation_snapshot || {};
        const incomeStandard = ruleSnapshot.incomeStandard || {};
        const reference = [
          incomeStandard.ruleDocument,
          incomeStandard.officialReference,
          incomeStandard.reference,
          ruleSnapshot.taxRule?.reference,
          ...(ruleSnapshot.adjustments || []).map((adjustment) => adjustment.legalReference),
        ].filter(Boolean).join("; ");
        [
          formatDate(assessment.created_at),
          assessment.assessment_period,
          `${formatNumber(assessment.daily_income)} ETB`,
          total === null ? "Awaiting tax assessment" : `${formatNumber(total)} ETB`,
          `${formatNumber(paid)} ETB`,
          balance === null ? "—" : `${formatNumber(balance)} ETB`,
          assessment.assessment_status,
          reference || "—",
        ].forEach((value) => {
          const cell = document.createElement("td");
          cell.textContent = value;
          row.append(cell);
        });
        assessments.append(row);
      });
    }

    const payments = $("#taxAssessmentPayments");
    payments.replaceChildren();
    if (!result.payments.length) {
      const row = document.createElement("tr");
      row.innerHTML = "<td colspan=\"4\">No payments recorded.</td>";
      payments.append(row);
    } else {
      result.payments.forEach((payment) => {
        const row = document.createElement("tr");
        [
          formatDate(payment.collected_at),
          payment.tax_category,
          payment.payment_method,
          `${formatNumber(payment.amount)} ETB`,
        ].forEach((value) => {
          const cell = document.createElement("td");
          cell.textContent = value;
          row.append(cell);
        });
        payments.append(row);
      });
    }

    const balance = document.createElement("p");
    balance.className = "assessment-current-balance";
    if (taxpayer.daily_income === null) {
      balance.textContent = "Current balance: awaiting daily-income assignment.";
    } else if (result.currentBalance === null) {
      balance.textContent = "Current balance: awaiting tax assessment.";
    } else {
      balance.textContent =
        `Current outstanding balance: ${formatNumber(result.currentBalance)} ETB`;
      if (Number(result.currentLatePenalty) > 0) {
        const penalty = document.createElement("p");
        penalty.textContent =
          `Late penalty: ${formatNumber(result.currentLatePenalty)} ETB`;
        details.append(penalty);
      }
    }
    details.append(balance);
    $("#taxAssessmentDetails").hidden = false;
    $("#taxAssessmentMessage").textContent =
      "Review the business center, then assign or update daily income using the legal references below.";
  }

  async function loadTaxAssessmentDashboard() {
    const [result, announcementResult] = await Promise.all([
      apiRequest("/api/role/dashboard"),
      apiRequest("/api/announcements"),
    ]);
    $("#taxAssessmentMessage").textContent =
      `${result.summary.total} taxpayer records available for TIN lookup.`;
    $("#taxAssessmentDetails").hidden = true;
    const ruleDocumentSelect = $("#taxAssessmentRuleDocument");
    ruleDocumentSelect.replaceChildren(
      new Option("Select a tax rule document", ""),
      ...announcementResult.taxRuleDocuments.map((title) => new Option(title, title)),
    );
    const officialReferenceSelect = $("#taxAssessmentOfficialReference");
    officialReferenceSelect.replaceChildren(
      new Option("Select an official reference", ""),
      ...announcementResult.officialTaxLawReferences.map(
        (title) => new Option(title, title),
      ),
    );
  }

  function updateTaxpayerIncomeDisplay(taxpayer) {
    $("#taxpayerDailyIncome").textContent = taxpayer.daily_income === null
      ? "Not assigned"
      : `${formatNumber(taxpayer.daily_income)} ETB`;
    $("#taxpayerIncomeRuleDocument").textContent =
      taxpayer.daily_income_rule_document || "Not recorded";
    $("#taxpayerIncomeOfficialReference").textContent =
      taxpayer.daily_income_official_reference || "Not recorded";
  }

  function updateTaxpayerCalculationDisplay(taxpayer, calculation) {
    const formatEtb = (amount) =>
      `${formatNumber(amount || 0, { maximumFractionDigits: 2 })} ETB`;
    const awaitingAssessmentMessage = taxpayer.daily_income === null
      ? "Awaiting daily-income assignment"
      : "Awaiting tax assessment";
    $("#taxpayerAnnualIncome").textContent = calculation
      ? formatEtb(calculation.grossIncome)
      : translateText(awaitingAssessmentMessage);
    $("#taxpayerTaxDue").textContent = calculation
      ? formatEtb(calculation.assessedTax)
      : translateText(awaitingAssessmentMessage);
    $("#taxpayerDeductions").textContent =
      calculation ? formatEtb(calculation.deductions) : "—";
    $("#taxpayerExemptions").textContent =
      calculation ? formatEtb(calculation.exemptions) : "—";
    $("#taxpayerPenalties").textContent = calculation
      ? formatEtb(
          Number(calculation.penalties || 0) +
            Number(calculation.latePenalty || 0),
        )
      : "—";
    $("#taxpayerOtherAdjustments").textContent =
      calculation ? formatEtb(calculation.otherAdjustments) : "—";
    $("#taxpayerTotalPayable").textContent = calculation
      ? formatEtb(calculation.totalTaxPayable)
      : translateText("Not calculated");
    $("#taxpayerAmountPaid").textContent =
      calculation ? formatEtb(calculation.amountPaid) : "—";
    $("#taxpayerBalance").textContent = calculation
      ? formatEtb(calculation.outstandingBalance)
      : "—";
    const transferAmount = $("#taxpayerBankTransferAmount");
    transferAmount.value = calculation
      ? Number(calculation.outstandingBalance).toFixed(2)
      : "";
    transferAmount.max = transferAmount.value;
    $("#taxpayerBankTransferSubmit").disabled =
      !taxpayerManualTransferAvailable ||
      !calculation ||
      Number(calculation.outstandingBalance) <= 0;
  }

  function updateTaxpayerCollectionNotice(notification) {
    const notice = $("#taxpayerCollectionNotice");
    notice.hidden = !notification;
    if (!notification) return;
    const statusMessages = {
      scheduled: "Collection is scheduled to open.",
      open: "Collection is open.",
      overdue:
        "The collection deadline has passed. Outstanding amounts remain payable; late penalties apply after the grace period.",
    };
    const periods = {
      annual: "Annual",
      half_year: "Half-year",
      quarter_year: "Quarter-year",
    };
    $("#taxpayerCollectionStatus").textContent = translateText(
      statusMessages[notification.status] || "Collection is open.",
    );
    $("#taxpayerCollectionPeriod").textContent = translateText(
      periods[notification.period] || notification.period,
    );
    $("#taxpayerCollectionDates").textContent =
      `${notification.startDate} – ${notification.endDate}`;
    $("#taxpayerCollectionAmountDue").textContent =
      notification.amountDue === null
        ? translateText("Not calculated")
        : translateText(
            `${formatNumber(notification.amountDue, { maximumFractionDigits: 2 })} ETB`,
          );
  }

  async function refreshTaxpayerIncomeDisplay() {
    if (
      document.visibilityState !== "visible" ||
      $("#taxpayerDashboard").hidden
    ) return;
    try {
      const result = await apiRequest("/api/taxpayer/session");
      updateTaxpayerManualTransferAvailability(result);
      updateTaxpayerIncomeDisplay(result.taxpayer);
      updateTaxpayerCalculationDisplay(result.taxpayer, result.calculation);
      updateTaxpayerCollectionNotice(result.collectionNotification);
      renderTaxpayerTransferReview(result);
      updateTaxpayerClearanceCertificate(result);
    } catch (error) {
      clearInterval(taxpayerIncomeRefreshTimer);
      taxpayerIncomeRefreshTimer = null;
      showToast(`Unable to refresh taxpayer information: ${error.message}`);
    }
  }

  async function loadTaxpayerDashboard() {
    const [result, paymentOptions] = await Promise.all([
      apiRequest("/api/taxpayer/session"),
      apiRequest("/api/taxpayer/payment-options"),
    ]);
    const taxpayer = result.taxpayer;
    const pendingPayment = (result.paymentIntents || []).find(
      (intent) =>
        intent.status === "pending" &&
        String(intent.assessment_id) === String(result.assessment?.id),
    );
    const pendingBankTransfer = (result.bankTransfers || []).find(
      (transfer) =>
        transfer.status === "pending" &&
        String(transfer.assessment_id) === String(result.assessment?.id),
    );
    const hasPendingPayment = Boolean(pendingPayment);
    const hasPendingBankTransfer = Boolean(pendingBankTransfer);
    taxpayerHasBankAccounts = Boolean(paymentOptions.manualTransferAvailable);
    updateTaxpayerManualTransferAvailability(result);
    renderTaxpayerBankAccounts(paymentOptions.bankAccounts || []);
    showDashboardOverview($("#taxpayerDashboard"));
    closeServiceDetailPage();
    document.body.classList.add("taxpayer-mode");
    document.body.classList.add("admin-mode");
    $("#taxpayerDashboard").hidden = false;
    updateProfileMenu(
      $("#taxpayerDashboard"),
      taxpayer.owner_name || taxpayer.organization_name,
      "taxpayer",
      taxpayer.photo_path,
    );
    updateDashboardMenu(
      $("#taxpayerDashboard"),
      taxpayer.owner_name || taxpayer.organization_name,
    );
    ["adminDashboard", "managerDashboard", "financeDashboard", "registrarDashboard", "taxAssessmentDashboard"].forEach((id) => {
      $(`#${id}`).hidden = true;
    });
    $("#taxpayerPortalName").textContent =
      `${taxpayer.owner_name} · ${taxpayer.tax_category}`;
    $("#taxpayerOrganization").textContent = taxpayer.organization_name;
    $("#taxpayerOwner").textContent = taxpayer.owner_name;
    $("#taxpayerTin").textContent = taxpayer.tin_number;
    $("#taxpayerLicense").textContent = taxpayer.license_number;
    updateTaxpayerIncomeDisplay(taxpayer);
    updateTaxpayerCalculationDisplay(taxpayer, result.calculation);
    updateTaxpayerCollectionNotice(result.collectionNotification);
    renderTaxpayerTransferReview(result);
    updateTaxpayerClearanceCertificate(result);
    if (taxpayerIncomeRefreshTimer === null) {
      taxpayerIncomeRefreshTimer = setInterval(
        refreshTaxpayerIncomeDisplay,
        15000,
      );
    }
    const photo = $("#taxpayerPhoto");
    photo.replaceChildren();
    if (taxpayer.photo_path) {
      const image = document.createElement("img");
      image.src = taxpayer.photo_path;
      image.alt = taxpayer.organization_name;
      photo.append(image);
    } else {
      photo.textContent = "No photo";
    }
    $("#taxpayerBankTransferStatus").textContent = hasPendingBankTransfer
      ? `Your ${pendingBankTransfer.institution_name} transfer is awaiting verification. Reference: ${pendingBankTransfer.transfer_reference}.`
      : hasPendingPayment
        ? "A previous payment is still pending. Contact Finance to resolve it before submitting a bank transfer."
      : (paymentOptions.bankAccounts || []).length
        ? "Finance will verify your transfer before it is recorded as paid."
        : "Finance has not configured any bank or wallet accounts yet.";
    const history = $("#taxpayerPaymentHistory");
    history.replaceChildren();
    const historyRows = [
      ...result.payments.map((payment) => ({
        ...payment,
        status: "successful",
        receiptId: payment.id,
      })),
      ...(result.paymentIntents || [])
        .filter((intent) => intent.status !== "successful")
        .map((intent) => ({
          ...intent,
          payment_method: "Previous payment",
          collected_at: intent.created_at,
          receiptId: null,
        })),
      ...(result.bankTransfers || [])
        .filter((transfer) => transfer.status !== "approved")
        .map((transfer) => ({
        ...transfer,
        payment_method: `${transfer.institution_name} · ${transfer.transfer_reference}`,
        collected_at: transfer.created_at,
        bankTransfer: true,
        receiptId: null,
        })),
    ].sort(
      (left, right) =>
        new Date(right.collected_at).getTime() -
        new Date(left.collected_at).getTime(),
    );
    if (!historyRows.length) {
      const row = document.createElement("tr");
      row.innerHTML = "<td colspan=\"6\">No payments recorded yet.</td>";
      history.append(row);
    } else {
      historyRows.forEach((payment) => {
        const row = document.createElement("tr");
        const values = [
          formatDate(payment.collected_at),
          payment.tax_category,
          payment.payment_method,
          `${formatNumber(payment.amount)} ETB`,
          payment.status === "successful"
            ? "Successful"
            : payment.status === "rejected"
              ? "Rejected"
            : payment.status === "failed"
              ? "Failed"
              : "Pending",
        ];
        values.forEach((value) => {
          const cell = document.createElement("td");
          cell.textContent = value || "";
          row.append(cell);
        });
        const receiptCell = document.createElement("td");
        if (payment.receiptId) {
          const receiptButton = document.createElement("button");
          receiptButton.className = "chip";
          receiptButton.type = "button";
          receiptButton.textContent = "View receipt";
          receiptButton.addEventListener("click", () => {
            window.open(
              localizedDocumentUrl(
                `/api/taxpayer/receipt/${encodeURIComponent(payment.receiptId)}`,
              ),
              "_blank",
              "noopener,noreferrer",
            );
          });
          receiptCell.append(receiptButton);
        } else if (payment.bankTransfer && payment.status === "pending") {
          const reviewLabel = document.createElement("span");
          reviewLabel.textContent = "Under Finance review";
          receiptCell.append(reviewLabel);
          if (payment.proof_content_type) {
            const proofLink = document.createElement("a");
            proofLink.className = "chip";
            proofLink.href =
              `/api/taxpayer/bank-transfers/${encodeURIComponent(payment.id)}/proof`;
            proofLink.target = "_blank";
            proofLink.rel = "noopener noreferrer";
            proofLink.textContent = "View proof";
            receiptCell.append(document.createElement("br"), proofLink);
          }
        } else if (payment.bankTransfer && payment.status === "rejected") {
          receiptCell.textContent = payment.review_note
            ? `Reason: ${payment.review_note}`
            : "Transfer could not be verified.";
          if (payment.proof_content_type) {
            const proofLink = document.createElement("a");
            proofLink.className = "chip";
            proofLink.href =
              `/api/taxpayer/bank-transfers/${encodeURIComponent(payment.id)}/proof`;
            proofLink.target = "_blank";
            proofLink.rel = "noopener noreferrer";
            proofLink.textContent = "View proof";
            receiptCell.append(document.createElement("br"), proofLink);
          }
        } else if (payment.status === "pending") {
          receiptCell.textContent =
            "Previous payment is pending; contact Finance.";
        } else {
          receiptCell.textContent = "—";
        }
        row.append(receiptCell);
        history.append(row);
      });
    }
    await processPaymentReturn();
  }

  async function processPaymentReturn() {
    const currentUrl = new URL(window.location.href);
    const chapaTxRef = currentUrl.searchParams.get("chapa_tx_ref");
    const arifpayTxRef = currentUrl.searchParams.get("arifpay_tx_ref");
    const txRef = chapaTxRef || arifpayTxRef;
    if (!txRef) return;
    currentUrl.searchParams.delete("chapa_tx_ref");
    currentUrl.searchParams.delete("chapa_status");
    currentUrl.searchParams.delete("arifpay_tx_ref");
    currentUrl.searchParams.delete("arifpay_status");
    window.history.replaceState(
      {},
      "",
      `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`,
    );
    const provider = arifpayTxRef ? "ArifPay" : "Chapa";
    try {
      const payment = await apiRequest(
        `/api/taxpayer/payments/${encodeURIComponent(txRef)}/status`,
      );
      if (payment.status === "successful") {
        showToast(`${provider} verified your payment. The receipt is available in payment history.`);
      } else if (payment.status === "failed") {
        showToast(`${provider} reported a failed payment. No receipt was issued.`);
      } else {
        showToast("Payment is still pending verification. No receipt has been issued yet.");
      }
      await loadTaxpayerDashboard();
    } catch (error) {
      showToast(`Could not verify the payment status: ${error.message}`);
    }
  }

  async function openAdminDashboard(account) {
    currentAdmin = account;
    closeServiceDetailPage();
    modal.classList.remove("on", "is-required");
    $("#closeModal").hidden = false;
    document.body.classList.add("admin-mode");
    ["adminDashboard", "managerDashboard", "financeDashboard", "registrarDashboard", "taxAssessmentDashboard"].forEach((id) => {
      showDashboardOverview($(`#${id}`));
      $(`#${id}`).hidden = true;
    });
    const dashboardId = {
      system_administrator: "adminDashboard",
      manager: "managerDashboard",
      finance_officer: "financeDashboard",
      registrar_officer: "registrarDashboard",
      tax_assessment_officer: "taxAssessmentDashboard",
    }[account.role];
    if (dashboardId) {
      updateProfileMenu(
        $(`#${dashboardId}`),
        account.full_name || account.username,
        account.role,
        account.profile_photo,
      );
      updateDashboardMenu(
        $(`#${dashboardId}`),
        account.full_name || account.username,
      );
    }
    if (account.role === "system_administrator") {
    $("#adminDashboard").hidden = false;
      try {
        await loadAdminDashboard();
      } catch (error) {
        showToast(error.message);
      }
    } else if (account.role === "manager") {
      $("#managerDashboard").hidden = false;
      await loadManagerDashboard();
    } else if (account.role === "finance_officer") {
      $("#financeDashboard").hidden = false;
      renderFinanceBankAccountForm(
        FINANCE_BANK_ACCOUNT_PROVIDERS.map((provider) => ({
          ...provider,
          accountName: "",
          accountNumber: "",
        })),
      );
      $("#financePaymentAccountStatus").textContent =
        translateText("Loading bank and wallet account settings…");
      try {
        await loadFinanceDashboard();
      } catch (error) {
        showToast(
          `${translateText("Unable to load finance dashboard:")} ${translateText(error.message)}`,
        );
      }
    } else if (account.role === "registrar_officer") {
      $("#registrarDashboard").hidden = false;
      await loadRegistrarDashboard();
    } else if (account.role === "tax_assessment_officer") {
      $("#taxAssessmentDashboard").hidden = false;
      await loadTaxAssessmentDashboard();
    }
  }

  async function restoreAdminSession() {
    try {
      const result = await apiRequest("/api/auth/session");
      if (!result.authenticated) return;
      currentAdmin = result.account;
      if (result.account.mustChangePassword) {
        requirePasswordChange();
      } else {
        await openAdminDashboard(result.account);
      }
    } catch (error) {
      showToast(`Admin sign-in is unavailable: ${error.message}`);
    }
  }

  async function restoreTaxpayerSession() {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("chapa_tx_ref") && !params.has("arifpay_tx_ref")) return;
    try {
      await loadTaxpayerDashboard();
    } catch (error) {
      if (error.status !== 401) {
        showToast(`Unable to restore the payment result: ${error.message}`);
      }
    }
  }

  function createSocialSvgIcon(paths) {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    paths.forEach((d) => {
      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", d);
      svg.append(path);
    });
    return svg;
  }

  function applyOrganizationContactDetails(contact) {
    const contactFields = [
      { key: "email", label: "Email:", input: "#organizationContactEmail" },
      { key: "whatsapp", label: "WhatsApp:", input: "#organizationContactWhatsApp" },
      { key: "officePhone", label: "Office phone:", input: "#organizationContactOfficePhone" },
    ];
    const socialFields = [
      {
        key: "facebook",
        label: "Facebook",
        input: "#organizationSocialFacebook",
        paths: [
          "M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5Z",
        ],
      },
      {
        key: "instagram",
        label: "Instagram",
        input: "#organizationSocialInstagram",
        paths: [
          "M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2Zm-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6Zm9.65 1.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
        ],
      },
      {
        key: "x",
        label: "X",
        input: "#organizationSocialX",
        paths: [
          "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z",
        ],
      },
      {
        key: "youtube",
        label: "YouTube",
        input: "#organizationSocialYouTube",
        paths: [
          "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814ZM9.545 15.568V8.432L15.818 12l-6.273 3.568Z",
        ],
      },
      {
        key: "telegram",
        label: "Telegram",
        input: "#organizationSocialTelegram",
        paths: [
          "M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0Zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635Z",
        ],
      },
      {
        key: "tiktok",
        label: "TikTok",
        input: "#organizationSocialTikTok",
        paths: [
          "M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1Z",
        ],
      },
    ];
    if (
      !contact ||
      contactFields.some(({ key }) => typeof contact[key] !== "string") ||
      socialFields.some(({ key }) => typeof contact[key] !== "string")
    ) {
      throw new Error("Organization contact information could not be loaded.");
    }

    const footer = $("#organizationContactLine");
    footer.replaceChildren();
    contactFields.forEach(({ key, label, input }) => {
      const value = contact[key].trim();
      $(input).value = contact[key];
      if (!value) return;

      const item = document.createElement("span");
      item.className = "footer-contact-item";
      const fieldLabel = document.createElement("strong");
      fieldLabel.textContent = label;
      if (footer.childElementCount) {
        footer.append(document.createTextNode(" | "));
      }
      item.append(fieldLabel, document.createTextNode(` ${value}`));
      footer.append(item);
    });
    const socialLinks = $("#organizationSocialLinks");
    socialLinks.replaceChildren();
    socialFields.forEach(({ key, label, input, paths }) => {
      const value = contact[key].trim();
      $(input).value = contact[key];
      if (!value) return;
      let isValidUrl = false;
      try {
        const url = new URL(value);
        isValidUrl = ["http:", "https:"].includes(url.protocol);
      } catch {
        isValidUrl = false;
      }
      if (!isValidUrl) return;
      const link = document.createElement("a");
      link.href = value;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.className = `social-link social-${key}`;
      link.setAttribute("aria-label", `${label} account`);
      link.title = `${label} account`;
      const symbol = document.createElement("span");
      symbol.className = "social-icon";
      symbol.setAttribute("aria-hidden", "true");
      symbol.append(createSocialSvgIcon(paths));
      link.append(symbol);
      socialLinks.append(link);
    });
    socialLinks.hidden = socialLinks.childElementCount === 0;
    const hasContact = footer.childElementCount > 0;
    footer.hidden = !hasContact;
    $("#organizationContactHeading").hidden = !hasContact;
  }

  async function loadOrganizationContactDetails() {
    const result = await apiRequest("/api/organization-contact");
    applyOrganizationContactDetails(result);
  }

  async function loadHeadOfCenterPhoto() {
    const result = await apiRequest("/api/public/manager-profile");
    updateHeadOfCenterPhoto(result.profile_photo);
  }

  const DEFAULT_TAX_LAW_PUBLICATIONS = [
    {
      title: "የፌደራል የገቢ ግብር አዋጅ",
      body: "Federal Income Tax Proclamation (official tax-law PDF).",
      category: "law",
      document_path: "assets/pdf/tax-law.pdf",
    },
    {
      title: "ፌዯራሌ ነጋሪት ጋዜጣ",
      body: "Federal Negarit Gazeta official tax declaration (Document 1).",
      category: "law",
      document_path: "assets/pdf/declaretion-1.pdf",
    },
    {
      title: "FEDERAL NEGARIT GAZETA-2",
      body: "Federal Negarit Gazeta official tax declaration (Document 2).",
      category: "law",
      document_path: "assets/pdf/declaretion-2.pdf",
    },
    {
      title: "FEDERAL NEGARIT GAZETA-3",
      body: "Federal Negarit Gazeta official tax declaration (Document 3).",
      category: "law",
      document_path: "assets/pdf/declaretion-3.pdf",
    },
    {
      title: "FEDERAL NEGARIT GAZETA 4",
      body: "Federal Negarit Gazeta official tax declaration (Document 4).",
      category: "law",
      document_path: "assets/pdf/declaretion-4.pdf",
    },
  ];

  function createPdfThumbnailElement(announcement) {
    const images = getAnnouncementImages(announcement);
    const documents = getAnnouncementDocuments(announcement);
    const primaryPdf = documents[0] || null;
    const hasPdf = Boolean(primaryPdf);
    const wrapper = hasPdf
      ? document.createElement("a")
      : document.createElement("div");
    wrapper.className = "yt-thumb";
    if (hasPdf) {
      wrapper.href = primaryPdf;
      wrapper.target = "_blank";
      wrapper.rel = "noopener noreferrer";
      wrapper.setAttribute("aria-label", `Open PDF: ${announcement.title}`);
    }

    if (images.length) {
      const img = document.createElement("img");
      img.className = "yt-thumb-img";
      img.src = images[0];
      img.alt = announcement.title;
      wrapper.append(img);
    } else {
      const cover = document.createElement("div");
      cover.className = `yt-pdf-cover ${
        announcement.category === "publication" ? "is-publication" : "is-law"
      }`;

      const pagePreview = document.createElement("div");
      pagePreview.className = "yt-pdf-sheet";
      pagePreview.setAttribute("aria-hidden", "true");
      const sheetHeader = document.createElement("span");
      sheetHeader.className = "yt-pdf-sheet-tag";
      sheetHeader.textContent = hasPdf ? "PDF" : "INFO";
      const sheetLines = document.createElement("div");
      sheetLines.className = "yt-pdf-sheet-lines";
      for (let i = 0; i < 4; i += 1) {
        sheetLines.append(document.createElement("span"));
      }
      pagePreview.append(sheetHeader, sheetLines);

      const coverContent = document.createElement("div");
      coverContent.className = "yt-pdf-cover-text";
      const eyebrow = document.createElement("span");
      eyebrow.className = "yt-pdf-eyebrow";
      eyebrow.textContent =
        announcement.category === "publication"
          ? "Tax Publication"
          : announcement.category === "law"
          ? "Official Tax Law"
          : "Public News";
      const coverTitle = document.createElement("strong");
      coverTitle.className = "yt-pdf-cover-title";
      coverTitle.textContent = announcement.title;
      coverContent.append(eyebrow, coverTitle);

      cover.append(coverContent, pagePreview);
      wrapper.append(cover);
    }

    const badge = document.createElement("span");
    badge.className = "yt-thumb-badge";
    if (documents.length > 1) {
      badge.textContent = `${documents.length} PDFs`;
    } else if (hasPdf) {
      badge.textContent = "PDF";
    } else {
      badge.textContent = "Article";
    }
    wrapper.append(badge);

    if (hasPdf) {
      const hoverHint = document.createElement("span");
      hoverHint.className = "yt-thumb-hover";
      hoverHint.setAttribute("aria-hidden", "true");
      hoverHint.textContent = documents.length > 1 ? "Open PDF 1" : "Open PDF";
      wrapper.append(hoverHint);
    }

    return wrapper;
  }

  function createYouTubeStyleDocumentCard(announcement) {
    const images = getAnnouncementImages(announcement);
    const documents = getAnnouncementDocuments(announcement);
    const primaryPdf = documents[0] || null;

    const card = document.createElement("article");
    card.className = "card yt-card";
    card.append(createPdfThumbnailElement(announcement));

    if (images.length > 1) {
      const extraGallery = document.createElement("div");
      extraGallery.className = "yt-extra-images";
      images.slice(1).forEach((imagePath, index) => {
        const imgLink = document.createElement("a");
        imgLink.href = imagePath;
        imgLink.target = "_blank";
        imgLink.rel = "noopener noreferrer";
        imgLink.setAttribute("aria-label", `${announcement.title} image ${index + 2}`);
        const thumb = document.createElement("img");
        thumb.src = imagePath;
        thumb.alt = `${announcement.title} image ${index + 2}`;
        imgLink.append(thumb);
        extraGallery.append(imgLink);
      });
      card.append(extraGallery);
    }

    const body = document.createElement("div");
    body.className = "yt-card-body";

    const avatar = document.createElement("img");
    avatar.className = "yt-channel-avatar";
    avatar.src = "assets/images/logo.png";
    avatar.alt = "";

    const meta = document.createElement("div");
    meta.className = "yt-card-meta";

    const heading = document.createElement("h3");
    heading.className = "yt-card-title";
    if (primaryPdf) {
      const titleLink = document.createElement("a");
      titleLink.href = primaryPdf;
      titleLink.target = "_blank";
      titleLink.rel = "noopener noreferrer";
      titleLink.textContent = announcement.title;
      heading.append(titleLink);
    } else {
      heading.textContent = announcement.title;
    }

    const channelRow = document.createElement("p");
    channelRow.className = "yt-card-sub";
    const categoryText = announcementCategoryLabel(announcement.category);
    const dateValue = announcement.updated_at || announcement.created_at;
    const datePart = dateValue ? ` · ${formatDate(dateValue)}` : "";
    channelRow.textContent = `Tax Center · ${categoryText}${datePart}`;

    const desc = document.createElement("p");
    desc.className = "yt-card-desc";
    desc.textContent = announcement.body;

    meta.append(heading, channelRow, desc);

    if (documents.length) {
      const actionsRow = document.createElement("div");
      actionsRow.className = "yt-card-actions";
      documents.forEach((docPath, index) => {
        const documentLink = document.createElement("a");
        documentLink.className = "yt-card-action";
        documentLink.href = docPath;
        documentLink.target = "_blank";
        documentLink.rel = "noopener noreferrer";
        documentLink.textContent =
          documents.length === 1
            ? "Open official PDF"
            : `Open PDF ${index + 1}`;
        actionsRow.append(documentLink);
      });
      meta.append(actionsRow);
    }

    body.append(avatar, meta);
    card.append(body);
    return card;
  }

  function renderTaxLawPublications(legalDocuments) {
    const lawGrid = $("#publicTaxLawDocuments");
    const lawMessage = $("#taxLawLoadMessage");
    lawGrid.replaceChildren();
    if (!legalDocuments.length) {
      lawMessage.textContent =
        "No official tax-law documents or publications have been published by the Manager yet.";
      return;
    }
    lawMessage.textContent =
      "Use these public documents and tax publications to check the legal basis for daily-income assignments.";
    legalDocuments.forEach((announcement) => {
      lawGrid.append(createYouTubeStyleDocumentCard(announcement));
    });
  }

  async function loadPublicAnnouncements() {
    const message = $("#newsLoadMessage");
    const emptyMessage = $("#newsEmptyMessage");
    const grid = $("#newsGrid");
    try {
      const result = await apiRequest("/api/announcements");
      $$("#newsGrid .posted-announcement").forEach((card) => card.remove());
      const newsItems = result.announcements.filter(
        (announcement) => !["law", "publication"].includes(announcement.category),
      );
      newsItems.forEach((announcement) => {
        const images = getAnnouncementImages(announcement);
        const documents = getAnnouncementDocuments(announcement);
        if (documents.length) {
          const card = createYouTubeStyleDocumentCard(announcement);
          card.classList.add("posted-announcement");
          grid.append(card);
          return;
        }
        const card = document.createElement("article");
        card.className = "card posted-announcement";
        if (images.length) {
          const image = document.createElement("img");
          image.className = "news-image";
          image.src = images[0];
          image.alt = announcement.title;
          card.append(image);
          if (images.length > 1) {
            const gallery = document.createElement("div");
            gallery.className = "yt-extra-images news-gallery";
            images.slice(1).forEach((imagePath, index) => {
              const imgLink = document.createElement("a");
              imgLink.href = imagePath;
              imgLink.target = "_blank";
              imgLink.rel = "noopener noreferrer";
              imgLink.setAttribute("aria-label", `${announcement.title} image ${index + 2}`);
              const thumb = document.createElement("img");
              thumb.src = imagePath;
              thumb.alt = `${announcement.title} image ${index + 2}`;
              imgLink.append(thumb);
              gallery.append(imgLink);
            });
            card.append(gallery);
          }
        }
        const heading = document.createElement("h3");
        heading.textContent = announcement.title;
        const text = document.createElement("p");
        text.className = "news-body";
        text.textContent = announcement.body;
        const date = document.createElement("time");
        date.dateTime = announcement.created_at;
        date.textContent = formatDate(announcement.created_at);
        card.append(heading, text, date);
        grid.append(card);
      });
      const legalDocuments = result.announcements.filter((announcement) =>
        ["law", "publication"].includes(announcement.category),
      );
      renderTaxLawPublications(legalDocuments);
      message.hidden = true;
      message.textContent = "";
      emptyMessage.hidden = newsItems.length > 0;
    } catch (error) {
      message.hidden = false;
      message.textContent = `Public news is unavailable: ${error.message}`;
      emptyMessage.hidden = true;
      renderTaxLawPublications(DEFAULT_TAX_LAW_PUBLICATIONS);
    }
  }

  function goToSlide(index) {
    slideIndex = index;
    $$(".slide").forEach((slide, position) => {
      slide.classList.toggle("on", position === index);
    });
    $$(".dots button").forEach((dot, position) => {
      dot.classList.toggle("on", position === index);
      dot.setAttribute("aria-current", position === index ? "true" : "false");
    });
  }

  async function loadTaxEstimatorCategories() {
    const result = await apiRequest("/api/tax-estimator/options");
    setSelectOptions("#estimatorCategory", result.taxCategories, "Select tax category");
  }

  async function calculateTax() {
    const result = $("#res");
    const dailyIncome = $("#estimatorDailyIncome").value;
    if (!dailyIncome || !Number.isFinite(Number(dailyIncome)) || Number(dailyIncome) < 0) {
      result.textContent = "Please enter a valid non-negative daily income.";
      return;
    }
    if (!$("#estimatorCategory").value) {
      result.textContent = "Select a tax category.";
      return;
    }

    result.textContent = "Calculating annualized income and tax…";
    try {
      const estimate = await apiRequest("/api/tax-estimator/calculate", {
        method: "POST",
        body: JSON.stringify({
          taxCategoryId: $("#estimatorCategory").value,
          dailyIncome,
          period: $("#estimatorPeriod").value,
        }),
      });
      const formatEtb = (amount) =>
        `${formatNumber(amount || 0, { maximumFractionDigits: 2 })} ETB`;
      const lines = [
        `Category: ${estimate.taxCategory}`,
        `Annualized income (300 working days): ${formatEtb(estimate.calculation.annualIncome)}`,
        `Applicable annual tax rate: ${estimate.calculation.taxRatePercent}%`,
        `Annual tax: ${formatEtb(estimate.calculation.annualTax)}`,
        `Tax payable for selected period: ${formatEtb(estimate.calculation.totalTaxPayable)}`,
      ];
      result.textContent = lines.join("\n");
    } catch (error) {
      result.textContent = error.message;
    }
  }

  const amharicTranslations = window.siteAmharic || {};
  const gofignaTranslations = window.siteGofigna || {};
  let languageTranslations =
    language === "gofigna" ? gofignaTranslations : amharicTranslations;
  const textSources = new WeakMap();
  const attributeSources = new WeakMap();
  const localizableAttributes = [
    "alt",
    "placeholder",
    "title",
    "aria-label",
    "data-info-title",
    "data-info-body",
    "data-toast",
  ];
  const gofignaFallbacks = [
    ["Full name", "Ubbai sunttaa"],
    ["Email address", "Iimeelaa"],
    ["Phone number", "Bilbila payduwaa"],
    ["Organization", "Oosetta"],
    ["Home", "Gara"],
    ["Services", "Oosota"],
    ["News", "Odduwaa"],
    ["Laws", "Higgeta"],
    ["About", "Nuabaa"],
    ["Contact", "Gayttite"],
    ["Login", "Gelite"],
    ["Logout", "Kiyite"],
    ["Log out", "Kiyite"],
    ["Taxpayer", "Gibira qanxxiya"],
    ["Payment", "Qanxxuwa"],
    ["Payments", "Qanxxota"],
    ["History", "Kase oduwaa"],
    ["Profile", "Gabbaa"],
    ["Password", "Qonccaa"],
    ["Username", "Go'ettijja sunttaa"],
    ["Status", "Hanan"],
    ["Active", "De'iya"],
    ["Deactivated", "Doo'iya"],
    ["Name", "Sunttaa"],
    ["Date", "Gallassi"],
    ["Method", "Ogge"],
    ["Amount", "Miishsha"],
    ["Receipt", "Xaafiya"],
    ["Category", "Shaahuwaa"],
    ["Tax", "Gibiraa"],
    ["Income", "Geliyo miishsha"],
    ["Daily", "Gallassaa"],
    ["Annual", "Laita"],
    ["Annualized", "Laita"],
    ["Balance", "Attida miishsha"],
    ["Outstanding", "Attida"],
    ["Due", "Qanxxiyo"],
    ["Paid", "Qanxxida"],
    ["Amount due", "Qanxxiyo miishsha"],
    ["Amount paid", "Qanxxida miishsha"],
    ["Amount (ETB)", "Miishsha (Bir)"],
    ["Payment method", "Qanxxiyo oge"],
    ["Complete payment", "Qanxxuwa pola"],
    ["Submit payment", "Qanxxuwa kiitta"],
    ["View license card", "Paattiyo kaarda be'a"],
    ["Change password", "Qonccaa laamma"],
    ["Search", "Koyya"],
    ["Save", "Wotta"],
    ["Cancel", "Qucca"],
    ["Send", "Kiitta"],
    ["Close", "Gordda"],
    ["Back", "Gugga"],
    ["Next", "Hara"],
    ["Previous", "Kase"],
    ["Loading", "Oottishe"],
    ["Error", "Cimma"],
    ["Success", "Lo'ida"],
    ["Overview", "Ubbaa qoncce"],
    ["Dashboard", "Gara"],
    ["Manager", "Huuphiya"],
    ["Officer", "Oosanchcha"],
    ["Account", "Xafettiyaa"],
    ["Accounts", "Xafettiyeta"],
    ["Role", "Oosuwa"],
    ["Actions", "Oosota"],
    ["Department", "Shaahuwaa"],
    ["Employee", "Oosanchcha"],
    ["Female", "Macca"],
    ["Male", "Attuma"],
    ["Other", "Hara"],
    ["Message sent. Thank you!", "Kiitai kiittides. Galate!"],
    ["Subscribed!", "Xaafettadasa!"],
  ];

  function applyGofignaFallback(value) {
    if (language !== "gofigna") return value;
    let translated = value;
    for (const [source, target] of gofignaFallbacks) {
      translated = translated.replace(
        new RegExp(`\\b${source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"),
        target,
      );
    }
    return translated.replace(/(^|[ \t])ETB([.,;:]|$)/g, "$1Bir$2");
  }

  function translateText(value) {
    if (language !== "am" && language !== "gofigna") return value;
    if (language === "gofigna" && gofignaTranslations[value])
      return gofignaTranslations[value];
    if (language === "am" && amharicTranslations[value])
      return amharicTranslations[value];
    const arrowLabel = value.match(/^← (.+)$/);
    if (arrowLabel && languageTranslations[arrowLabel[1]])
      return `← ${languageTranslations[arrowLabel[1]]}`;
    const colonLabel = value.match(/^(.+):$/);
    if (colonLabel && languageTranslations[colonLabel[1]]) {
      const separator = language === "am" ? "፦" : ":";
      return `${languageTranslations[colonLabel[1]]}${separator}`;
    }
    const currencyAmount = value.match(/^(.+) ETB$/);
    if (currencyAmount) {
      return `${currencyAmount[1]} ${languageTranslations.ETB}`;
    }
    const patterns = [
      [
        /^Show slide (\d+)$/,
        (_, number) =>
          language === "gofigna"
            ? `${number}ffaa beeshsha`
            : `ስላይድ ${number} አሳይ`,
      ],
      [
        /^Public news is unavailable: (.*)$/,
        (_, error) =>
          language === "gofigna"
            ? `Asaa odduwaa beettanawu danddayenna: ${translateText(error)}`
            : `ይፋዊ ዜና አይገኝም፦ ${translateText(error)}`,
      ],
      [
        /^Admin sign-in is unavailable: (.*)$/,
        (_, error) =>
          language === "gofigna"
            ? `Administrshinii geliyo beettanawu danddayenna: ${translateText(error)}`
            : `የአስተዳዳሪ መግቢያ አይገኝም፦ ${translateText(error)}`,
      ],
      [
        /^Legal publications are unavailable: (.*)$/,
        (_, error) =>
          language === "gofigna"
            ? `Higgee attamay beettanawu danddayenna: ${translateText(error)}`
            : `ሕጋዊ ህትመቶች አይገኙም፦ ${translateText(error)}`,
      ],
      [
        /^Unable to refresh taxpayer information: (.*)$/,
        (_, error) =>
          language === "gofigna"
            ? `Gibira qanxxiya odduwaa ooraxissanawu danddayenna: ${translateText(error)}`
            : `የግብር ከፋይ መረጃን ማደስ አልተቻለም፦ ${translateText(error)}`,
      ],
      [
        /^Current outstanding balance: (.*)$/,
        (_, amount) =>
          language === "gofigna"
            ? `Haattiya attida miishsha: ${amount}`
            : `የአሁኑ ያልተከፈለ ቀሪ ሂሳብ፦ ${amount}`,
      ],
      [
        /^Your (.+) transfer of (.+) ETB is being checked by Finance\. Reference: (.+)\.$/,
        (_, institution, amount, reference) =>
          language === "gofigna"
            ? `${institution} wottiyo ${amount} ${languageTranslations.ETB} Finance qoncceessees. Maree: ${reference}.`
            : `የ${institution} ዝውውር ${amount} ${languageTranslations.ETB} በፋይናንስ እየተረጋገጠ ነው። ማጣቀሻ፦ ${reference}።`,
      ],
      [
        /^Finance approved your transfer\. Your remaining assessed balance is (.+) ETB\.$/,
        (_, amount) =>
          language === "gofigna"
            ? `Finance ne wottiyo maata immides. Attida miishshi ${amount} ${languageTranslations.ETB}.`
            : `ፋይናንስ ዝውውርዎን አጽድቋል። የቀረው የተገመገመ ቀሪ ሂሳብ ${amount} ${languageTranslations.ETB} ነው።`,
      ],
      [
        /^Transfer approved and payment recorded\. Remaining balance: (.+) ETB\.$/,
        (_, amount) =>
          language === "gofigna"
            ? `Wottiyo maata imettides; qanxxiyo xaafettides. Attida miishsha: ${amount} ${languageTranslations.ETB}.`
            : `ዝውውሩ ጸድቋል፤ ክፍያው ተመዝግቧል። ቀሪ ሂሳብ፦ ${amount} ${languageTranslations.ETB}።`,
      ],
      [
        /^Your (.+) transfer is awaiting verification\. Reference: (.+)\.$/,
        (_, institution, reference) =>
          language === "gofigna"
            ? `${institution} wottiyo qoncceissanau naagees. Maree: ${reference}.`
            : `የ${institution} ዝውውር ማረጋገጫን በመጠባበቅ ላይ ነው። ማጣቀሻ፦ ${reference}።`,
      ],
      [
        /^Transfer exceeds the outstanding balance of (.+) ETB\.$/,
        (_, amount) =>
          language === "gofigna"
            ? `Wottiyo attida miishshaa darida: ${amount} ${languageTranslations.ETB}.`
            : `ዝውውሩ ከ${amount} ${languageTranslations.ETB} ያልተከፈለ ቀሪ ሂሳብ በላይ ነው።`,
      ],
      [
        /^Payment exceeds the outstanding balance of (.+) ETB\.$/,
        (_, amount) =>
          language === "gofigna"
            ? `Qanxxiyo attida miishshaa darida: ${amount} ${languageTranslations.ETB}.`
            : `ክፍያው ከ${amount} ${languageTranslations.ETB} ያልተከፈለ ቀሪ ሂሳብ በላይ ነው።`,
      ],
      [
        /^The review was saved, but the dashboard could not refresh: (.*)$/,
        (_, error) =>
          language === "gofigna"
            ? `Maare xaafettida; dashboard ooraxissanawu danddayibeenna: ${translateText(error)}`
            : `ግምገማው ተቀምጧል፤ ዳሽቦርዱን ማደስ አልተቻለም፦ ${translateText(error)}`,
      ],
      [
        /^Late penalty: (.*) ETB$/,
        (_, amount) =>
          language === "gofigna"
            ? `Guddida kaasuwaa: ${amount} ${languageTranslations.ETB}`
            : `${languageTranslations["Late penalty"]}፦ ${amount} ${languageTranslations.ETB}`,
      ],
      [
        /^Tax collection opens on (.+)\.$/,
        (_, date) =>
          language === "gofigna"
            ? `Gibira shiishshuwa ${date} gallassi doommana.`
            : `የግብር አሰባሰብ ${date} ቀን ይጀምራል።`,
      ],
      [
        /^Current daily income: (.*) ETB\. New daily income: (.*) ETB under (.*), effective (.*?)(?: to (.*))?\.$/,
        (_, current, next, rule, start, end) =>
          language === "gofigna"
            ? `Haattiya gallassaa geliyo miishsha: ${current} ${languageTranslations.ETB}. Ooratta gallassaa geliyo miishsha: ${next} ${languageTranslations.ETB}; higgiyaa: ${rule}; doommiyo gallassi: ${start}${end ? ` gede ${end}` : ""}.`
            : `የአሁኑ የዕለት ገቢ፦ ${current} ${languageTranslations.ETB}። አዲስ የዕለት ገቢ፦ ${next} ${languageTranslations.ETB} በደንቡ መሠረት ${rule}፣ የሚተገበርበት ${start}${end ? ` እስከ ${end}` : ""}።`,
      ],
      [
        /^Record payment — (.*)$/,
        (_, name) =>
          language === "gofigna"
            ? `Qanxxiyo miishsha xaafa — ${name}`
            : `ክፍያ መዝግብ — ${name}`,
      ],
      [
        /^Reset password — (.*)$/,
        (_, name) =>
          language === "gofigna"
            ? `Qonccaa ooraxissa — ${name}`
            : `የይለፍ ቃል ዳግም አዘጋጅ — ${name}`,
      ],
      [
        /^Open PDF: (.*)$/,
        (_, title) =>
          language === "gofigna"
            ? `PDF dooya: ${translateText(title)}`
            : `ፒዲኤፍ ክፈት፦ ${translateText(title)}`,
      ],
    ];
    for (const [pattern, translate] of patterns) {
      const match = value.match(pattern);
      if (match) return translate(...match);
    }
    if (value.includes("\n")) {
      return value
        .split("\n")
        .map((line) => {
          const separator = line.indexOf(": ");
          if (separator < 0) return applyGofignaFallback(line);
          const label = line.slice(0, separator);
          const translatedLabel = languageTranslations[label];
          if (!translatedLabel) return applyGofignaFallback(line);
          let content = line
            .slice(separator)
            .replace(/\bETB\b/g, languageTranslations.ETB);
          if (label === "Official rule") {
            content = content.replace(
              "(effective for ",
              `(${languageTranslations["effective for"]} `,
            );
          }
          return `${translatedLabel}${content}`;
        })
        .join("\n");
    }
    return applyGofignaFallback(value);
  }

  function localizeTextNode(node) {
    let source = textSources.get(node);
    if (!source) {
      source = { original: node.nodeValue, applied: node.nodeValue };
      textSources.set(node, source);
    } else if (node.nodeValue !== source.applied) {
      source.original = node.nodeValue;
    }

    const original = source.original;
    const trimmed = original.trim();
    if (!trimmed) return;
    const leading = original.slice(0, original.indexOf(trimmed));
    const trailing = original.slice(original.indexOf(trimmed) + trimmed.length);
    const value = `${leading}${translateText(trimmed)}${trailing}`;
    if (node.nodeValue !== value) node.nodeValue = value;
    source.applied = value;
  }

  function localizeAttribute(element, attribute) {
    const current = element.getAttribute(attribute);
    if (current === null) return;
    let sources = attributeSources.get(element);
    if (!sources) {
      sources = new Map();
      attributeSources.set(element, sources);
    }
    let source = sources.get(attribute);
    if (!source) {
      source = { original: current, applied: current };
      sources.set(attribute, source);
    } else if (current !== source.applied) {
      source.original = current;
    }
    const value = translateText(source.original);
    if (current !== value) element.setAttribute(attribute, value);
    source.applied = value;
  }

  function localizeNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      localizeTextNode(node);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.matches("script, style")) return;
    localizableAttributes.forEach((attribute) =>
      localizeAttribute(node, attribute),
    );
    node.childNodes.forEach(localizeNode);
  }

  function applyLanguage() {
    localizeNode(document.body);
    document.documentElement.lang =
      language === "gofigna" ? "gof" : language;
    document.title = translateText(
      "South Ethiopia Gofa Zone Sawla City Administration Mehal Ketema Kebele Tax Center",
    );
    $("#lang").value = language;
    updateClock();
  }

  function setLanguage(selectedLanguage) {
    language = selectedLanguage;
    languageTranslations =
      language === "gofigna" ? gofignaTranslations : amharicTranslations;
    localStorage.setItem("site-language", language);
    applyLanguage();
  }

  const languageObserver = new MutationObserver((records) => {
    records.forEach((record) => {
      if (record.type === "characterData") {
        localizeTextNode(record.target);
      } else if (record.type === "attributes") {
        localizeAttribute(record.target, record.attributeName);
      } else {
        record.addedNodes.forEach(localizeNode);
      }
    });
  });
  languageObserver.observe(document.body, {
    attributes: true,
    attributeFilter: localizableAttributes,
    characterData: true,
    childList: true,
    subtree: true,
  });

  function updateClock() {
    $("#clock").textContent = new Date().toLocaleString(
      language === "am" ? "am-ET" : "en-GB",
      {
        dateStyle: language === "gofigna" ? "short" : "full",
        timeStyle: "medium",
      },
    );
  }

  applyLanguage();
  updateClock();
  setInterval(updateClock, 1000);
  $("#yr").textContent = new Date().getFullYear();

  $("#theme").addEventListener("click", () => {
    const root = document.documentElement;
    root.dataset.theme = root.dataset.theme === "dark" ? "" : "dark";
  });

  $("#lang").addEventListener("change", (event) =>
    setLanguage(event.target.value),
  );

  menuToggle.addEventListener("click", () => {
    const isOpen = nav.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });

  const slides = $$(".slide");
  slides.forEach((_, index) => {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.setAttribute("aria-label", `Show slide ${index + 1}`);
    dot.addEventListener("click", () => goToSlide(index));
    $(".dots").append(dot);
  });
  goToSlide(0);
  setInterval(() => goToSlide((slideIndex + 1) % slides.length), 5000);

  $("#calculateButton").addEventListener("click", calculateTax);
  $("#estimatorDailyIncome").addEventListener("keydown", (event) => {
    if (event.key === "Enter") calculateTax();
  });
  loadTaxEstimatorCategories().catch((error) => {
    $("#estimatorCategory").replaceChildren(new Option("Categories unavailable", ""));
    $("#res").textContent = error.message;
  });
  loadPublicAnnouncements();
  loadOrganizationContactDetails().catch((error) => showToast(error.message));
  loadHeadOfCenterPhoto().catch((error) =>
    console.error("Could not load the Head of Center profile photo:", error),
  );

  $$(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      $$(".tab").forEach((item) => item.classList.toggle("on", item === tab));
      $$(".pane").forEach((pane) => {
        pane.classList.toggle("on", pane.id === tab.dataset.t);
      });
    });
  });

  $("#loginButton").addEventListener("click", openLoginModal);
  $("#taxpayerLoginButton").addEventListener("click", openTaxpayerLoginModal);
  $("#closeModal").addEventListener("click", closeModal);
  modalBody.addEventListener("submit", async (event) => {
    const form = event.target;
    if (form.id === "taxpayerLoginForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        const result = await apiRequest("/api/taxpayer/login", {
          method: "POST",
          body: JSON.stringify(values),
        });
        if (result.mustChangePassword) {
          requireTaxpayerPasswordChange();
        } else {
          modal.classList.remove("on");
          await loadTaxpayerDashboard();
        }
      } catch (error) {
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    } else if (form.id === "taxpayerChangePasswordForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (values.newPassword !== values.confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }
      try {
        await apiRequest("/api/taxpayer/change-password", {
          method: "POST",
          body: JSON.stringify({ newPassword: values.newPassword }),
        });
        passwordChangeRequired = false;
        modal.classList.remove("on");
        await loadTaxpayerDashboard();
      } catch (error) {
        setAuthError(error.message);
      }
    } else if (form.id === "taxpayerSelfChangePasswordForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (values.newPassword !== values.confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        await apiRequest("/api/taxpayer/change-password", {
          method: "POST",
          body: JSON.stringify({
            currentPassword: values.currentPassword,
            newPassword: values.newPassword,
          }),
        });
        modal.classList.remove("on");
        showToast("Your taxpayer password was changed.");
        await loadTaxpayerDashboard();
      } catch (error) {
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    } else if (form.id === "selfChangePasswordForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (values.newPassword !== values.confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        await apiRequest("/api/auth/change-password", {
          method: "POST",
          body: JSON.stringify({
            currentPassword: values.currentPassword,
            newPassword: values.newPassword,
          }),
        });
        modal.classList.remove("on");
        showToast("Your password was changed.");
        await loadAdminDashboard();
      } catch (error) {
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    } else if (form.id === "resetPasswordForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (values.newPassword !== values.confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        await apiRequest(
          `/api/admin/accounts/${encodeURIComponent(modalBody.dataset.resetAccountId)}/reset-password`,
          { method: "POST", body: JSON.stringify(values) },
        );
        modal.classList.remove("on");
        showToast("Password saved. The account must change it at next login.");
        await loadAdminDashboard();
      } catch (error) {
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    } else if (form.id === "resetTaxpayerPasswordForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (values.newPassword !== values.confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        await apiRequest(
          `/api/taxpayers/${encodeURIComponent(modalBody.dataset.resetTaxpayerId)}/reset-password`,
          { method: "POST", body: JSON.stringify(values) },
        );
        modal.classList.remove("on");
        showToast("Temporary password saved. The taxpayer must change it at next login.");
      } catch (error) {
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    } else if (form.id === "paymentForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      try {
        await apiRequest(`/api/taxpayers/${encodeURIComponent(modalBody.dataset.paymentTaxpayerId)}/payment`, {
          method: "POST",
          body: JSON.stringify(values),
        });
        modal.classList.remove("on");
        showToast("Payment recorded successfully.");
        await loadFinanceDashboard();
      } catch (error) {
        setAuthError(error.message);
      }
    } else if (form.id === "loginForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        const result = await apiRequest("/api/auth/login", {
          method: "POST",
          body: JSON.stringify(values),
        });
        if (result.mustChangePassword) {
          requirePasswordChange();
          return;
        }
        const sessionResult = await apiRequest("/api/auth/session");
        await openAdminDashboard(sessionResult.account);
      } catch (error) {
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    } else if (form.id === "changePasswordForm") {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (values.newPassword !== values.confirmPassword) {
        setAuthError("The passwords do not match.");
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        const result = await apiRequest("/api/auth/change-password", {
          method: "POST",
          body: JSON.stringify({ newPassword: values.newPassword }),
        });
        passwordChangeRequired = false;
        const sessionResult = await apiRequest("/api/auth/session");
        await openAdminDashboard(sessionResult.account);
      } catch (error) {
        if (error.code === "PASSWORD_CHANGE_REQUIRED") {
          requirePasswordChange();
        }
        setAuthError(error.message);
      } finally {
        submit.disabled = false;
      }
    }
  });
  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeModal();
  });
  $$("[data-dashboard-back]").forEach((button) => {
    button.addEventListener("click", () => {
      const dashboard = button.closest("main");
      showDashboardOverview(dashboard);
      dashboard
        .querySelector(".admin-heading, .role-heading")
        .scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  $$("[data-dashboard-menu-items]").forEach((items) => {
    items.addEventListener("click", (event) => {
      const button = event.target.closest(
        "[data-menu-overview], [data-menu-target], [data-menu-action]",
      );
      if (!button) return;
      const dashboard = button.closest("main");
      if (button.hasAttribute("data-menu-overview")) {
        showDashboardOverview(dashboard);
        button.closest(".dashboard-menu").open = false;
        dashboard
          .querySelector(".admin-heading, .role-heading")
          .scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const destinationId =
        button.dataset.menuAction || button.dataset.menuTarget;
      const destination = dashboard.querySelector(`#${destinationId}`);
      if (!destination) {
        showToast("This dashboard activity is unavailable.");
        return;
      }
      showDashboardActivity(dashboard, destination);
      button.closest(".dashboard-menu").open = false;
      if (button.dataset.menuAction) {
        destination.click();
        return;
      }
    });
  });
  $$(".dashboard-menu").forEach(setupDashboardMenu);
  setupProfilePhotoChange();
  document.addEventListener("click", (event) => {
    const activeMenu = event.target.closest(".profile-menu, .dashboard-menu");
    $$(".profile-menu[open], .dashboard-menu[open]").forEach((menu) => {
      if (menu === activeMenu) return;
      menu.open = false;
    });
    if (activeMenu) return;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    $$(".profile-menu[open], .dashboard-menu[open]").forEach((menu) => {
      menu.open = false;
    });
    if (modal.classList.contains("on")) closeModal();
    else if (document.body.classList.contains("service-page-mode")) closeServiceDetailPage();
  });

  const rolePrefix = {
    manager: "mgr",
    registrar_officer: "rgl",
    finance_officer: "fnc",
    tax_assessment_officer: "tas",
  };
  $("#newAdminRole").addEventListener("change", (event) => {
    $("#usernamePreview").textContent = `${rolePrefix[event.target.value]}1`;
  });

  $("#adminProfileInfo").addEventListener("click", (event) => {
    event.currentTarget.closest(".profile-menu").open = false;
    openAdminProfileModal();
  });

  $("#adminChangePassword").addEventListener("click", (event) => {
    event.currentTarget.closest(".profile-menu").open = false;
    openSelfPasswordChange();
  });

  $$(".roleChangePassword").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.currentTarget.closest(".profile-menu").open = false;
      openSelfPasswordChange();
    });
  });

  $("#taxpayerChangePassword").addEventListener("click", (event) => {
    event.currentTarget.closest(".profile-menu").open = false;
    openTaxpayerSelfPasswordChange();
  });

  $$(".roleLogout").forEach((button) => {
    button.addEventListener("click", async () => {
      await apiRequest("/api/auth/logout", { method: "POST" });
      ["adminDashboard", "managerDashboard", "financeDashboard", "registrarDashboard", "taxAssessmentDashboard"].forEach((id) => {
        $(`#${id}`).hidden = true;
      });
      document.body.classList.remove("admin-mode");
      currentAdmin = null;
      openLoginModal();
    });
  });

  $("#taxpayerKebele").addEventListener("change", () => {
    updateRegistrationAreas();
  });
  $("#taxpayerCategory").addEventListener("change", () => {
    clearMismatchedRegistrationType("#taxpayerCategory", "#taxpayerBusinessType");
  });
  $("#taxpayerBusinessType").addEventListener("change", () => {
    syncRegistrationCategory("#taxpayerCategory", "#taxpayerBusinessType");
  });
  $("#taxpayerBankTransferForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = $("#taxpayerBankTransferSubmit");
    submit.disabled = true;
    try {
      await apiRequest("/api/taxpayer/bank-transfers", {
        method: "POST",
        body: new FormData(form),
      });
      form.reset();
      showToast(
        translateText(
          "Transfer submitted. It will remain pending until Finance verifies it.",
        ),
      );
      await loadTaxpayerDashboard();
    } catch (error) {
      showToast(translateText(error.message));
    } finally {
      submit.disabled = !taxpayerManualTransferAvailable;
    }
  });

  $("#viewTaxpayerClearanceCertificate").addEventListener("click", () => {
    window.open(
      localizedDocumentUrl("/api/taxpayer/clearance-certificate"),
      "_blank",
      "noopener,noreferrer",
    );
  });

  $("#viewTaxpayerLicense").addEventListener("click", () => {
    window.open(
      localizedDocumentUrl("/api/taxpayer/license"),
      "_blank",
      "noopener,noreferrer",
    );
  });

  $("#taxpayerLogout").addEventListener("click", async () => {
    $("#taxpayerDashboard .profile-menu").open = false;
    await apiRequest("/api/taxpayer/logout", { method: "POST" });
    clearInterval(taxpayerIncomeRefreshTimer);
    taxpayerIncomeRefreshTimer = null;
    $("#taxpayerDashboard").hidden = true;
    document.body.classList.remove("taxpayer-mode", "admin-mode");
    openLoginModal();
  });

  $$("[data-attendance-period]").forEach((button) => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await apiRequest("/api/manager/attendance/start", {
          method: "POST",
          body: JSON.stringify({ period: button.dataset.attendancePeriod }),
        });
        showToast("10-minute attendance window started.");
        await loadManagerDashboard();
      } catch (error) {
        showToast(error.message);
      } finally {
        button.disabled = false;
      }
    });
  });

  $("#taxpayerForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await apiRequest("/api/taxpayers", {
        method: "POST",
        body: new FormData(event.currentTarget),
      });
      event.currentTarget.reset();
      await loadRegistrarDashboard();
      openTaxpayerIdCard(result.taxpayer, result.temporaryPassword);
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $("#editKebele").addEventListener("change", () => {
    updateRegistrationAreas("#editKebele", "#editBusinessArea");
    refreshEditDailyIncomePreview();
  });
  $("#editCategory").addEventListener("change", () => {
    clearMismatchedRegistrationType("#editCategory", "#editBusinessType");
    refreshEditDailyIncomePreview();
  });
  $("#editBusinessType").addEventListener("change", () => {
    syncRegistrationCategory("#editCategory", "#editBusinessType");
  });
  $("#registrarEditAssessmentReviewed").addEventListener(
    "change",
    updateRegistrarEditSaveButton,
  );
  $("#refreshRegistrarEditAssessment").addEventListener(
    "click",
    refreshEditDailyIncomePreview,
  );
  [
    "#editBusinessArea",
    "#editBusinessCondition",
    "#editBusinessType",
  ].forEach((selector) => {
    $(selector).addEventListener("change", refreshEditDailyIncomePreview);
  });
  $("#cancelRegistrarEdit").addEventListener("click", () => {
    editAssessmentPreviewRequest += 1;
    currentRegistrarEdit = null;
    originalEditClassification = null;
    $("#registrarEditForm").reset();
    $("#registrarEditPanel").hidden = true;
  });
  $("#registrarEditForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentRegistrarEdit) return;
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await apiRequest(
        `/api/taxpayers/${encodeURIComponent(currentRegistrarEdit.id)}`,
        {
          method: "PUT",
          body: new FormData(form),
        },
      );
      await loadRegistrarDashboard();
      showToast(
        result.classificationChanged
          ? "Taxpayer details updated and the corrected classification reassessed. Prior payments were retained."
          : "Taxpayer details updated.",
      );
    } catch (error) {
      showToast(error.message);
    } finally {
      updateRegistrarEditSaveButton();
    }
  });

  $("#createAdminForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await apiRequest("/api/admin/accounts", {
        method: "POST",
        body: new FormData(form),
      });
      form.reset();
      showTemporaryPassword(`${result.account.username}:`, result.temporaryPassword);
      await loadAdminDashboard();
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $("#financeBankAccountsForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const accounts = Array.from(
        $("#financeBankAccounts").querySelectorAll(".bank-account-config-card"),
        (card) => ({
          providerId: card.dataset.providerId,
          accountName: card.querySelector("[data-account-name]").value,
          accountNumber: card.querySelector("[data-account-number]").value,
        }),
      );
      const result = await apiRequest("/api/finance/bank-accounts", {
        method: "POST",
        body: JSON.stringify({ accounts }),
      });
      renderFinanceBankAccountForm(result.accounts);
      const configuredAccountCount = result.accounts.filter(
        (account) => account.accountNumber,
      ).length;
      const statusMessage =
        configuredAccountCount
          ? "Bank or wallet accounts configured."
          : "No bank or wallet accounts configured.";
      $("#financePaymentAccountStatus").textContent =
        translateText(statusMessage);
      showToast(translateText("Bank and wallet accounts saved."));
    } catch (error) {
      showToast(translateText(error.message));
    } finally {
      submit.disabled = false;
    }
  });

  $("#announcementCategory").addEventListener("change", () => {
    syncAnnouncementRemoveControls(editingAnnouncementItem);
  });

  $("#cancelAnnouncementEdit").addEventListener("click", () => {
    resetAnnouncementForm();
  });

  $("#announcementForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = $("#announcementSubmitButton");
    submit.disabled = true;
    try {
      const formData = new FormData(form);
      if (editingAnnouncementId) {
        if ($("#announcementRemoveImage").checked) {
          formData.set("removeImage", "true");
        }
        if ($("#announcementRemoveDocument").checked) {
          formData.set("removeDocument", "true");
        }
      }
      const isEditing = Boolean(editingAnnouncementId);
      await apiRequest(
        isEditing
          ? `/api/manager/announcements/${encodeURIComponent(editingAnnouncementId)}`
          : "/api/manager/announcements",
        {
          method: isEditing ? "PUT" : "POST",
          body: formData,
        },
      );
      resetAnnouncementForm();
      await Promise.all([loadManagerAnnouncements(), loadPublicAnnouncements()]);
      showToast(
        isEditing
          ? "Publication updated."
          : "Published on the public homepage.",
      );
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $("#organizationContactForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await apiRequest("/api/manager/organization-contact", {
        method: "POST",
        body: JSON.stringify({
          email: $("#organizationContactEmail").value,
          whatsapp: $("#organizationContactWhatsApp").value,
          officePhone: $("#organizationContactOfficePhone").value,
          facebook: $("#organizationSocialFacebook").value,
          instagram: $("#organizationSocialInstagram").value,
          x: $("#organizationSocialX").value,
          youtube: $("#organizationSocialYouTube").value,
          telegram: $("#organizationSocialTelegram").value,
          tiktok: $("#organizationSocialTikTok").value,
        }),
      });
      applyOrganizationContactDetails(result);
      showToast("Organization contact information saved.");
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $("#managerTaxCollectionForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await apiRequest("/api/manager/tax-collection-config", {
        method: "POST",
        body: JSON.stringify({
          period: $("#managerTaxCollectionPeriod").value,
          startDate: $("#managerTaxCollectionStartDate").value,
          endDate: $("#managerTaxCollectionEndDate").value,
          graceDays: $("#managerTaxPenaltyGraceDays").value,
          dailyPenaltyRatePercent: $("#managerTaxPenaltyDailyRate").value,
          penaltyCapAmount: $("#managerTaxPenaltyCap").value,
        }),
      });
      renderManagerTaxCollectionConfig(result);
      await renderRoleActivity("managerActivityList");
      showToast("Collection settings saved and activated.");
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $("#taxAssessmentLookupForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    const tin = $("#taxAssessmentTin").value.trim();
    submit.disabled = true;
    $("#taxAssessmentDetails").hidden = true;
    $("#taxAssessmentMessage").textContent = "Searching taxpayer records…";
    try {
      await loadTaxAssessmentTaxpayer(tin);
    } catch (error) {
      $("#taxAssessmentMessage").textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  $("#taxAssessmentUpdateForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await apiRequest(
        `/api/tax-assessment/taxpayers/${encodeURIComponent(selectedAssessmentTin)}/daily-income`,
        {
          method: "POST",
          body: JSON.stringify({
            dailyIncome: $("#taxAssessmentDailyIncome").value,
            ruleDocument: $("#taxAssessmentRuleDocument").value,
            officialReference: $("#taxAssessmentOfficialReference").value,
          }),
        },
      );
      form.reset();
      await loadTaxAssessmentTaxpayer(selectedAssessmentTin);
      showToast("Daily income assigned or updated. Previous assessments and payments were retained.");
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  $$("[data-account-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      accountFilter = button.dataset.accountFilter;
      $$("[data-account-filter]").forEach((item) =>
        item.classList.toggle("on", item === button),
      );
      loadAdminDashboard().catch((error) => showToast(error.message));
    });
  });

  $("#adminLogout").addEventListener("click", async () => {
    try {
      $("#adminDashboard .profile-menu").open = false;
      await apiRequest("/api/auth/logout", { method: "POST" });
      currentAdmin = null;
      passwordChangeRequired = false;
      document.body.classList.remove("admin-mode");
      $("#adminDashboard").hidden = true;
      closeModal();
    } catch (error) {
      showToast(error.message);
    }
  });

  $$(".card.click[data-service-key], .card.click[data-info-title]").forEach((card) => {
    const showCardInfo = () => openServiceDetailModal(card);
    card.addEventListener("click", showCardInfo);
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        showCardInfo();
      }
    });
  });

  $$("form[data-toast]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      showToast(form.dataset.toast);
      form.reset();
    });
  });

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      closeServiceDetailPage();
      nav.classList.remove("open");
      menuToggle.setAttribute("aria-expanded", "false");
    });
  });

  const brandLink = $("header .brand");
  if (brandLink) {
    brandLink.addEventListener("click", () => {
      closeServiceDetailPage();
    });
  }

  async function restoreSessions() {
    await restoreAdminSession();
    if (!currentAdmin) await restoreTaxpayerSession();
  }
  restoreSessions();
})();
