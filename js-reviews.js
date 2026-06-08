import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, addDoc, query, where, orderBy, getDocs,
  serverTimestamp, doc, runTransaction,
  getDoc, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyB84ryBf-iAAvghOR7iAfGL7raAfuWOp8Q",
  authDomain: "perfume-website-4b0bd.firebaseapp.com",
  projectId: "perfume-website-4b0bd",
  storageBucket: "perfume-website-4b0bd.firebasestorage.app",
  messagingSenderId: "205575077567",
  appId: "1:205575077567:web:62a6c3ced012ed9e8100a",
  measurementId: "G-BNTZX5ZB5Q"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();

// ✅ AUTO productId from HTML
const productId = document.getElementById("productPage")?.dataset?.productId;
if (!productId) throw new Error("Missing data-product-id on #productPage");
const productRef = doc(db, "products", productId);

const REVIEWS_PAGE_SIZE = 20;

function calcAvg(sum, count){
  return count ? Math.round((sum / count) * 10) / 10 : 0;
}

const toggleBtn = document.getElementById("toggleReview");
const reviewFormWrap = document.getElementById("reviewForm");
const cancelBtn = document.getElementById("cancelReview");
const ratingInput = document.getElementById("reviewRating");
const list = document.getElementById("reviewList");
const form = document.getElementById("reviewForm");

const starButtons = document.querySelectorAll("#starInput button");
function setStars(n) {
  ratingInput.value = String(n);
  starButtons.forEach(btn => {
    const v = Number(btn.dataset.v);
    btn.classList.toggle("active", v <= n);
    btn.style.opacity = v <= n ? "1" : ".25";
  });
}
starButtons.forEach(btn => btn.addEventListener("click", () => setStars(Number(btn.dataset.v))));
setStars(0);

async function requireLogin() {
  if (auth.currentUser) return auth.currentUser;
  const res = await signInWithPopup(auth, provider);
  return res.user;
}

function fillNameFromGoogle(user) {
  const nameInput = document.getElementById("reviewName");
  if (!nameInput) return;
  nameInput.value = user.displayName || user.email || "";
  nameInput.readOnly = true;
}

toggleBtn?.addEventListener("click", async () => {
  try {
    const user = await requireLogin();
    fillNameFromGoogle(user);
    reviewFormWrap.classList.remove("is-hidden");
  } catch (e) {
    alert(e.message);
    console.log(e);
  }
});

cancelBtn?.addEventListener("click", () => reviewFormWrap.classList.add("is-hidden"));

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, s => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[s]));
}
function starsText(n) {
  n = Math.max(0, Math.min(5, Number(n || 0)));
  return "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n);
}

// ✅ ADD REVIEW + update product totals
form?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const user = await requireLogin();
    const name = (document.getElementById("reviewName")?.value || "").trim();
    const text = (document.getElementById("reviewText")?.value || "").trim();
    const rating = Number(document.getElementById("reviewRating")?.value || 0);

    if (!text) return alert("Write your review text.");
    if (!rating || rating < 1) return alert("Pick a star rating (1–5).");

    // 1) create review
    await addDoc(collection(db, "reviews"), {
      productId,
      uid: user.uid,
      displayName: user.displayName || user.email || name || "Customer",
      text,
      rating,
      createdAt: serverTimestamp(),
      createdAtClient: Date.now()
    });

    // 2) update product totals
    await runTransaction(db, async (tx) => {
      const prodSnap = await tx.get(productRef);

      if (!prodSnap.exists()) {
        tx.set(productRef, {
          ratingSum: rating,
          ratingCount: 1,
          ratingAvg: rating
        }, { merge: true });
        return;
      }

      const prevSum = Number(prodSnap.data()?.ratingSum || 0);
      const prevCount = Number(prodSnap.data()?.ratingCount || 0);

      const nextSum = prevSum + rating;
      const nextCount = prevCount + 1;
      const nextAvg = calcAvg(nextSum, nextCount);

      tx.update(productRef, {
        ratingSum: nextSum,
        ratingCount: nextCount,
        ratingAvg: nextAvg
      });
    });

    // reset UI
    const reviewTextEl = document.getElementById("reviewText");
    if (reviewTextEl) reviewTextEl.value = "";
    setStars(0);
    reviewFormWrap.classList.add("is-hidden");

    await renderReviews();
  } catch (err) {
    alert(err.message);
    console.log(err);
  }
});

// ✅ IMPROVED render: use product totals + only latest 20 reviews
async function renderReviews() {
  try {
    list.innerHTML = "";

    // 1) product totals (fast)
    const prodSnap = await getDoc(productRef);
    const count = Number(prodSnap.data()?.ratingCount || 0);
    const avg = Number(prodSnap.data()?.ratingAvg || 0);

    document.getElementById("reviewCount").textContent = String(count);
    document.getElementById("avgRating").textContent = avg.toFixed(1);
    document.getElementById("avgStars").textContent = starsText(Math.round(avg));
    document.getElementById("reviewsText").textContent =
      count ? "Recent reviews" : "Be the first to write a review";

    // 2) latest N reviews only
    const q = query(
      collection(db, "reviews"),
      where("productId", "==", productId),
      orderBy("createdAt", "desc"),
      limit(REVIEWS_PAGE_SIZE)
    );

    const snap = await getDocs(q);
    const currentUid = auth.currentUser?.uid || null;

    snap.forEach(d => {
      const r = d.data();
      const reviewId = d.id;

      const div = document.createElement("div");
      div.className = "review-item";

      const canManage = currentUid && r.uid === currentUid;

      div.innerHTML = `
        <div class="review-top">
          <div>
            <div class="review-name">${escapeHtml(r.displayName || "Customer")}</div>
            <div class="review-date">${r.createdAt?.toDate ? r.createdAt.toDate().toLocaleDateString() : ""}</div>
          </div>
          <div class="review-stars">${starsText(r.rating || 0)}</div>
        </div>
        <div class="review-text">${escapeHtml(r.text || "")}</div>

        ${canManage ? `
          <div class="review-menu">
            <button class="menu-btn" type="button" data-menu-btn="${reviewId}" aria-label="More options">&#8942;</button>
            <div class="menu-dropdown" data-menu="${reviewId}">
              <button class="menu-item" type="button" data-edit="${reviewId}"><span class="menu-ico">✏️</span> Edit</button>
              <button class="menu-item delete" type="button" data-del="${reviewId}"><span class="menu-ico">🗑️</span> Delete</button>
            </div>
          </div>
        ` : ""}
      `;

      list.appendChild(div);
    });

  } catch (err) {
    console.log("renderReviews error:", err);
    alert("Reviews couldn't load. Open Console (F12) to see the error.");
  }
}

function closeAllMenus(){
  document.querySelectorAll(".menu-dropdown.open").forEach(m => m.classList.remove("open"));
}

document.addEventListener("click", (e) => {
  if (!e.target.closest(".review-menu") && !e.target.closest("#reviewForm") && !e.target.closest("#toggleReview")) {
    closeAllMenus();
  }
});

// ✅ MENU + EDIT + DELETE (with correct transactions)
list?.addEventListener("click", async (e) => {
  // menu toggle
  const btn = e.target.closest(".menu-btn");
  if (btn) {
    e.preventDefault();
    e.stopPropagation();
    const id = btn.dataset.menuBtn;
    const dropdown = document.querySelector(`[data-menu="${id}"]`);
    if (!dropdown) return;
    const isOpen = dropdown.classList.contains("open");
    closeAllMenus();
    dropdown.classList.toggle("open", !isOpen);
    return;
  }

  // delete
  const delId = e.target.closest("[data-del]")?.dataset?.del;
  if (delId) {
    closeAllMenus();
    if (!confirm("Delete this review?")) return;

    try {
      await runTransaction(db, async (tx) => {
        const reviewRef = doc(db, "reviews", delId);
        const reviewSnap = await tx.get(reviewRef);
        const prodSnap = await tx.get(productRef);

        if (!reviewSnap.exists()) return;

        const ratingToRemove = Number(reviewSnap.data()?.rating || 0);
        tx.delete(reviewRef);

        if (!prodSnap.exists()) return;

        const prevSum = Number(prodSnap.data()?.ratingSum || 0);
        const prevCount = Number(prodSnap.data()?.ratingCount || 0);

        const nextCount = Math.max(0, prevCount - 1);
        const nextSum = prevSum - ratingToRemove;
        const nextAvg = calcAvg(nextSum, nextCount);

        tx.update(productRef, {
          ratingSum: nextSum,
          ratingCount: nextCount,
          ratingAvg: nextAvg
        });
      });

      await renderReviews();
    } catch (err) {
      alert(err.message);
      console.log(err);
    }
    return;
  }

  // edit
  const editId = e.target.closest("[data-edit]")?.dataset?.edit;
  if (editId) {
    closeAllMenus();
    try {
      await requireLogin();

      const newText = prompt("Edit your review text:");
      if (newText === null) return;
      const text = newText.trim();
      if (!text) return alert("Review cannot be empty.");

      const newRatingStr = prompt("Edit rating (1-5):");
      if (newRatingStr === null) return;
      const newRating = Math.max(1, Math.min(5, Number(newRatingStr)));

      await runTransaction(db, async (tx) => {
        const reviewRef = doc(db, "reviews", editId);
        const reviewSnap = await tx.get(reviewRef);
        if (!reviewSnap.exists()) throw new Error("Review not found.");

        const oldRating = Number(reviewSnap.data()?.rating || 0);

        tx.update(reviewRef, {
          text,
          rating: newRating,
          updatedAt: serverTimestamp()
        });

        const prodSnap = await tx.get(productRef);
        if (!prodSnap.exists()) return;

        const prevSum = Number(prodSnap.data()?.ratingSum || 0);
        const prevCount = Number(prodSnap.data()?.ratingCount || 0);

        const nextSum = prevSum + (newRating - oldRating);
        const nextAvg = calcAvg(nextSum, prevCount);

        tx.update(productRef, {
          ratingSum: nextSum,
          ratingAvg: nextAvg
        });
      });

      await renderReviews();
    } catch (err) {
      alert(err.message);
      console.log(err);
    }
    return;
  }
});

renderReviews();
