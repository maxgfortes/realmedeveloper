// src/js/services/authService.js
//
// Único arquivo de autenticação do front-end do RealMe.
// Usado por login.html e register.html:
//   <script type="module" src="/src/js/services/authService.js"></script>
//
// Regra de ouro: nenhuma lógica sensível fica aqui. O front só faz duas coisas:
//   1) valida os campos pra não mandar requisição pro servidor à toa
//   2) chama a Cloud Function certa e trata a resposta
// Quem valida "de verdade", cria a conta, checa senha e aplica rate limit
// é o servidor (functions/index.js).

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getAuth,
  signInWithCustomToken,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  getFunctions,
  httpsCallable
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-functions.js";
import {
  initializeAppCheck,
  ReCaptchaV3Provider
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app-check.js";

const firebaseConfig = {
  apiKey: "AIzaSyB2N41DiH0-Wjdos19dizlWSKOlkpPuOWs",
  authDomain: "ifriendmatch.firebaseapp.com",
  projectId: "ifriendmatch",
  storageBucket: "ifriendmatch.appspot.com",
  messagingSenderId: "306331636603",
  appId: "1:306331636603:web:c0ae0bd22501803995e3de",
  measurementId: "G-D96BEW6RC3"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const functions = getFunctions(app); // se suas functions estiverem em outra região, use getFunctions(app, "sua-regiao")

// App Check: garante que só o seu app consegue chamar as Cloud Functions.
// Troque pela sua site key do reCAPTCHA v3 (console Firebase > App Check).
try {
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider("SUA_RECAPTCHA_V3_SITE_KEY"),
    isTokenAutoRefreshEnabled: true
  });
} catch (e) {
  console.warn("App Check não inicializado (defina sua site key em authService.js):", e);
}

setPersistence(auth, browserLocalPersistence).catch(console.error);

const callRegisterUser = httpsCallable(functions, "registerUser");
const callLogin = httpsCallable(functions, "login");
const callRequestPasswordReset = httpsCallable(functions, "requestPasswordReset");

/* ============================================================
   VALIDAÇÕES DO FRONT — espelham as regras do servidor só para
   não deixar o usuário mandar requisição com dado claramente errado.
   Quem decide de verdade é sempre o servidor.
   ============================================================ */

const validarEmail = (e) =>
  typeof e === "string" &&
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(e);

const validarNome = (nome) =>
  typeof nome === "string" &&
  /^[A-Za-zÀ-ÿ]+(?: [A-Za-zÀ-ÿ]+)*$/.test(nome.trim()) &&
  nome.trim().length >= 3;

const validarSobrenome = (sobrenome) =>
  typeof sobrenome === "string" &&
  /^[A-Za-zÀ-ÿ]+(?: [A-Za-zÀ-ÿ]+)*$/.test(sobrenome.trim()) &&
  sobrenome.trim().length >= 2;

const validarUsername = (u) => typeof u === "string" && /^(?=.{3,20}$)[a-z0-9_]+$/.test(u);

const validarSenha = (s) =>
  typeof s === "string" && /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(s);

const validarNascimento = (d) => {
  if (!d) return false;
  const n = new Date(d);
  if (isNaN(n.getTime())) return false;
  const hoje = new Date();
  let idade = hoje.getFullYear() - n.getFullYear();
  const aindaNaoFezAniversario =
    hoje.getMonth() < n.getMonth() ||
    (hoje.getMonth() === n.getMonth() && hoje.getDate() < n.getDate());
  if (aindaNaoFezAniversario) idade--;
  return idade >= 13 && idade < 120;
};

/* ============================================================
   CHAMADAS AO SERVIDOR
   ============================================================ */

function traduzErro(err) {
  if (err?.message) return err.message;
  return "Ocorreu um erro. Tente novamente.";
}

async function registrar({ nome, sobrenome, usuario, email, senha, nascimento, genero }) {
  try {
    const result = await callRegisterUser({ nome, sobrenome, usuario, email, senha, nascimento, genero });
    const { token } = result.data;
    await signInWithCustomToken(auth, token);
  } catch (err) {
    throw new Error(traduzErro(err));
  }
}

async function login(email, senha) {
  try {
    const result = await callLogin({ email, senha });
    const { token } = result.data;
    await signInWithCustomToken(auth, token);
  } catch (err) {
    throw new Error(traduzErro(err));
  }
}

async function recuperarSenha(email) {
  try {
    await callRequestPasswordReset({ email }); // rate limit acontece aqui, no servidor
  } catch (err) {
    throw new Error(traduzErro(err));
  }
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (err) {
    // nunca revela se o email existe ou não — ignora esse erro específico
    if (err.code !== "auth/user-not-found" && err.code !== "auth/invalid-email") {
      throw err;
    }
  }
}

function logout() {
  return signOut(auth);
}

/* ============================================================
   TOAST — popup discreto, 100% CSS, aparece e some sozinho
   ============================================================ */

function ensureToastStyles() {
  if (document.getElementById("rm-toast-styles")) return;
  const style = document.createElement("style");
  style.id = "rm-toast-styles";
  style.textContent = `
    #rm-toast {
      position: fixed;
      left: 50%;
      bottom: 28px;
      transform: translateX(-50%) translateY(12px);
      max-width: 90%;
      min-width: 400px;
      padding: 12px 18px;
      border-radius: 10px;
      font-size: 0.85rem;
      line-height: 1.3;
      color: #fff;
      background: #2a2a2a;
      text-align:center;
      box-shadow: 0 6px 18px rgba(0,0,0,.35);
      opacity: 0;
      pointer-events: none;
      transition: opacity .35s ease, transform .35s ease;
      z-index: 9999;
    }
    #rm-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
    #rm-toast.success { background: #383838; }
    #rm-toast.error { background: #383838; }
  `;
  document.head.appendChild(style);
}

function showToast(msg, type = "info", duration = 4000) {
  ensureToastStyles();
  let el = document.getElementById("rm-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "rm-toast";
    document.body.appendChild(el);
  }
  clearTimeout(el._hideTimeout);
  el.textContent = msg;
  el.className = type;
  // força reflow pra reiniciar a transição mesmo se o toast já estava visível
  void el.offsetWidth;
  el.classList.add("show");
  el._hideTimeout = setTimeout(() => el.classList.remove("show"), duration);
}

/* ============================================================
   HELPERS DE ERRO INLINE (usados no formulário)
   ============================================================ */

function getMsgBox(className) {
  return document.querySelector(`.${className}`);
}

function showError(msg) {
  const el = getMsgBox("error-message");
  if (el) {
    el.textContent = msg;
    el.style.display = "block";
  } else {
    showToast(msg, "error");
  }
  hideMessage("success-message");
}

function hideMessage(className) {
  const el = getMsgBox(className);
  if (el) el.style.display = "none";
}

function hideMessages() {
  hideMessage("error-message");
  hideMessage("success-message");
}

function showLoading(formEl, show, loadingText = "Processando...") {
  const btn = formEl?.querySelector('button[type="submit"]');
  if (!btn) return;
  if (show) {
    btn.dataset.originalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = loadingText;
  } else {
    btn.disabled = false;
    btn.textContent = btn.dataset.originalText || btn.textContent;
  }
}

let processando = false;

/* ============================================================
   LOGIN — só email e senha, do jeito mais direto possível
   ============================================================ */

async function handleLogin(event) {
  event.preventDefault();
  if (processando) return;
  hideMessages();

  const form = event.target;
  const email = document.getElementById("emaillog")?.value.trim();
  const senha = document.getElementById("passwordlog")?.value;

  if (!email || !senha) return showError("Preencha todos os campos.");
  if (!validarEmail(email)) return showError("Email inválido.");

  processando = true;
  showLoading(form, true, "Entrando...");

  try {
    await login(email, senha);
    window.location.href = "feed.html";
  } catch (err) {
    showError(err.message);
  } finally {
    processando = false;
    showLoading(form, false);
  }
}

/* ============================================================
   RECUPERAR SENHA — usa o email já digitado no campo de login,
   sem abrir modal nenhum. Feedback vem no toast.
   ============================================================ */

async function handleForgotPassword(event) {
  event.preventDefault();

  const emailInput = document.getElementById("emaillog");
  const email = emailInput?.value.trim();

  if (!email) {
    showToast("Digite seu email no campo acima primeiro.", "error");
    emailInput?.focus();
    return;
  }
  if (!validarEmail(email)) {
    showToast("Digite um email válido.", "error");
    emailInput?.focus();
    return;
  }

  const btn = event.target;
  const textoOriginal = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Enviando...";

  try {
    await recuperarSenha(email);
    showToast("Se existir uma conta com esse email, você vai receber um link em instantes.", "success", 5000);
  } catch (err) {
    showToast(err.message, "error", 5000);
  } finally {
    btn.disabled = false;
    btn.textContent = textoOriginal;
  }
}

/* ============================================================
   REGISTRO — valida tudo no front antes de gastar uma
   requisição com o servidor; quem decide de verdade é o backend.
   ============================================================ */

async function handleRegister(event) {
  event.preventDefault();
  if (processando) return;
  hideMessages();

  const form = event.target;
  const nome = document.getElementById("nome")?.value.trim();
  const sobrenome = document.getElementById("sobrenome")?.value.trim();
  const usuario = document.getElementById("usuario")?.value.trim().toLowerCase();
  const email = document.getElementById("email")?.value.trim().toLowerCase();
  const senha = document.getElementById("senha")?.value;
  const nascimento = document.getElementById("nascimento")?.value;
  const genero = document.getElementById("genero")?.value;

  if (!nome || !sobrenome || !usuario || !email || !senha || !nascimento || !genero) {
    return showError("Preencha todos os campos.");
  }
  if (!validarNome(nome)) {
    return showError("Nome inválido — use só letras, mínimo 3 caracteres.");
  }
  if (!validarSobrenome(sobrenome)) {
    return showError("Sobrenome inválido — use só letras, mínimo 2 caracteres.");
  }
  if (!validarUsername(usuario)) {
    return showError("Username inválido — 3 a 20 caracteres, letras minúsculas, números e _.");
  }
  if (!validarEmail(email)) {
    return showError("Email inválido.");
  }
  if (!validarSenha(senha)) {
    return showError("A senha deve ter 8+ caracteres, com maiúscula, minúscula e número.");
  }
  if (!validarNascimento(nascimento)) {
    return showError("Você precisa ter 13 anos ou mais.");
  }
  if (genero !== "masculino" && genero !== "feminino") {
    return showError("Selecione o gênero.");
  }

  processando = true;
  showLoading(form, true, "Criando conta...");

  try {
    await registrar({ nome, sobrenome, usuario, email, senha, nascimento, genero });
    window.location.href = "feed.html";
  } catch (err) {
    showError(err.message);
  } finally {
    processando = false;
    showLoading(form, false);
  }
}

/* ============================================================
   PASSO 1 DO REGISTRO (email + senha) — só avança pro passo 2
   se os dois campos forem válidos. Fica tudo aqui, não tem mais
   script solto dentro do register.html.
   ============================================================ */

function ensureFieldErrorStyles() {
  if (document.getElementById("rm-field-error-styles")) return;
  const style = document.createElement("style");
  style.id = "rm-field-error-styles";
  style.textContent = `
    .field-error {
      color: #ff4d4d;
      font-size: 0.78rem;
      margin-top: 4px;
      display: none;
    }
    .input input.invalid {
      border-color: #ff4d4d !important;
      outline-color: #ff4d4d !important;
    }
  `;
  document.head.appendChild(style);
}

function showFieldError(inputEl, msg) {
  ensureFieldErrorStyles();
  let errorEl = inputEl.parentNode.querySelector(".field-error");
  if (!errorEl) {
    errorEl = document.createElement("span");
    errorEl.className = "field-error";
    inputEl.parentNode.appendChild(errorEl);
  }
  inputEl.classList.add("invalid");
  errorEl.textContent = msg;
  errorEl.style.display = "block";
}

function clearFieldError(inputEl) {
  const errorEl = inputEl.parentNode.querySelector(".field-error");
  inputEl.classList.remove("invalid");
  if (errorEl) errorEl.style.display = "none";
}

function configurarPasso1Registro() {
  const emailInput = document.getElementById("email");
  const senhaInput = document.getElementById("senha");
  const continuarBtn = document.getElementById("continuar-btn");
  const voltarBtn = document.getElementById("voltar-btn");

  // se não existir esse conjunto de elementos, não é a página de registro
  if (!emailInput || !senhaInput || !continuarBtn) return;

  ensureFieldErrorStyles();

  emailInput.addEventListener("input", () => clearFieldError(emailInput));
  senhaInput.addEventListener("input", () => clearFieldError(senhaInput));

  continuarBtn.addEventListener("click", (e) => {
    e.preventDefault();

    const email = emailInput.value.trim();
    const senha = senhaInput.value;
    let hasError = false;

    if (!email) {
      showFieldError(emailInput, "O e-mail é obrigatório.");
      hasError = true;
    } else if (!validarEmail(email)) {
      showFieldError(emailInput, "Digite um e-mail válido.");
      hasError = true;
    } else {
      clearFieldError(emailInput);
    }

    if (!senha) {
      showFieldError(senhaInput, "A senha é obrigatória.");
      hasError = true;
    } else if (!validarSenha(senha)) {
      showFieldError(senhaInput, "Mínimo 8 caracteres, com maiúscula, minúscula e número.");
      hasError = true;
    } else {
      clearFieldError(senhaInput);
    }

    // email (ou senha) errado -> não avança pro passo 2, ponto final
    if (hasError) return;

    document.querySelector(".step1")?.classList.add("hidden");
    document.querySelector(".step2")?.classList.add("visible");
  });

  voltarBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    document.querySelector(".step1")?.classList.remove("hidden");
    document.querySelector(".step2")?.classList.remove("visible");
  });
}

/* ================= USERNAME: feedback visual ao vivo ================= */

function configurarValidacoes() {
  const u = document.getElementById("usuario");
  if (u) {
    u.addEventListener("input", () => {
      u.value = u.value.toLowerCase().replace(/[^a-z0-9_]/g, "");
      u.style.borderColor = validarUsername(u.value) ? "#51cf66" : "#ff6b6b";
    });
  }
}

/* ============================================================
   INIT — liga tudo assim que a página carrega
   ============================================================ */

document.addEventListener("DOMContentLoaded", () => {
  onAuthStateChanged(auth, (user) => {
    if (user && !processando) {
      window.location.href = "feed.html";
    }
  });

  configurarValidacoes();

  const path = window.location.pathname;

  if (path.includes("register.html")) {
    configurarPasso1Registro();
    document.querySelector("form")?.addEventListener("submit", handleRegister);
  } else if (path.includes("login.html")) {
    document.querySelector("form")?.addEventListener("submit", handleLogin);
    document.getElementById("forgetPassword")?.addEventListener("click", handleForgotPassword);
  }
});

export { auth, login, registrar, recuperarSenha, logout };