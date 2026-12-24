/* =================================
   AUTOMATIC SESSION LOADER
================================= */

async function loadSession() {
  const container = document.getElementById("sessionContent");
  const title = document.getElementById("sessionTitle");

  if (!container || !title) return;

  // Identify the current HTML filename
  const currentPage = window.location.pathname;

  // Extract session number from T1.html, T2.html, etc.
  const match = currentPage.match(/T(\d+)\.html$/i);

  if (!match) {
    console.log("No session page detected:", currentPage);
    return;
  }

  const sessionNumber = match[1];

  // Generate JSON file path
  const jsonPath = `./sessions/session${sessionNumber}.json`;

  console.log("Loading:", jsonPath);

  try {
    const response = await fetch(jsonPath);

    if (!response.ok) {
      throw new Error(
        `Session ${sessionNumber} not found. Status: ${response.status}`,
      );
    }

    const data = await response.json();

    title.textContent = data.title || "Untitled Session";
    container.innerHTML = "";

    if (Array.isArray(data.paragraphs)) {
      data.paragraphs.forEach((text) => {
        const paragraph = document.createElement("p");
        paragraph.textContent = text;
        container.appendChild(paragraph);
      });
    }

    console.log(`Session ${sessionNumber} loaded successfully!`);
  } catch (error) {
    console.error("Session loading error:", error);
    title.textContent = "Content unavailable";
    container.textContent = error.message;
  }
}

// Run the function when the page loads
document.addEventListener("DOMContentLoaded", loadSession);

/* =================================
   COMMENT FUNCTIONALITY (FIREBASE)
================================= */

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.5.0/firebase-app.js";
import {
  getDatabase,
  ref,
  push,
  set,
  onValue,
  runTransaction,
  serverTimestamp,
  query,
  orderByChild,
} from "https://www.gstatic.com/firebasejs/12.5.0/firebase-database.js";

// Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyALEWm9dIqEyJUCgoyzc_9CBXmZQKAA5II",
  authDomain: "my-blog-devotional.firebaseapp.com",
  databaseURL: "https://my-blog-devotional-default-rtdb.firebaseio.com",
  projectId: "my-blog-devotional",
  storageBucket: "my-blog-devotional.firebasestorage.app",
  messagingSenderId: "1052509795999",
  appId: "1:1052509795999:web:51b81fd1544ac8b56b14aa",
  measurementId: "G-JVGKPL6CB6",
};

const isFirebaseConfigured =
  firebaseConfig.apiKey &&
  firebaseConfig.apiKey !== "YOUR_API_KEY" &&
  firebaseConfig.databaseURL &&
  firebaseConfig.databaseURL !== "YOUR_DATABASE_URL";

let db = null;
if (isFirebaseConfigured) {
  const app = initializeApp(firebaseConfig);
  db = getDatabase(app);
}

// Identify the current post (e.g., "T1", "T2", or "general")
function getPostId() {
  const match = window.location.pathname.match(/\/([^/]+)\.html$/i);
  return match ? match[1] : "general";
}

function formatDate(timestamp) {
  if (!timestamp) return "Just now";
  return new Date(timestamp).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// EmailJS configuration (optional) — fill in to receive email alerts on new comments
const emailjsConfig = {
  serviceId: "service_v9loe7g",
  templateId: "template_qn286m8",
  publicKey: "_wBRQK3i1YKNwuA3c",
};

async function notifyAuthorByEmail(postId, author, text) {
  if (
    !emailjsConfig.serviceId ||
    emailjsConfig.serviceId === "YOUR_SERVICE_ID"
  ) {
    return;
  }

  try {
    const res = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service_id: emailjsConfig.serviceId,
        template_id: emailjsConfig.templateId,
        user_id: emailjsConfig.publicKey,
        template_params: {
          post_id: postId,
          author,
          message: text,
        },
      }),
    });
    if (!res.ok) {
      console.error("EmailJS error:", res.status, await res.text());
    }
  } catch (error) {
    console.warn("Email notification failed:", error);
  }
}

// Post a new top-level comment
async function addComment() {
  if (!db) {
    alert(
      "Comments are not connected yet. Please add your Firebase config in script.js.",
    );
    return;
  }

  const authorInput = document.getElementById("commentAuthor");
  const commentInput = document.getElementById("commentInput");
  const postBtn = document.getElementById("postCommentBtn");

  const author = (authorInput?.value || "").trim() || "Anonymous";
  const text = (commentInput?.value || "").trim();

  if (!text) {
    alert("Please write a comment first!");
    return;
  }
  if (text.length > 1000) {
    alert("Your comment is too long (max 1000 characters).");
    return;
  }

  postBtn.disabled = true;
  postBtn.textContent = "Posting...";

  try {
    const postCommentsRef = ref(db, `comments/${getPostId()}`);
    const newCommentRef = push(postCommentsRef);

    await set(newCommentRef, {
      author,
      text,
      likes: 0,
      createdAt: serverTimestamp(),
    });

    notifyAuthorByEmail(getPostId(), author, text);

    commentInput.value = "";
    updateCharCount();
  } catch (error) {
    console.error("Error posting comment:", error);
    alert("Unable to post your comment. Please try again.");
  } finally {
    postBtn.disabled = false;
    postBtn.textContent = "Post Comment";
  }
}

// Post a reply to a specific comment
async function addReply(commentId, replyAuthorInput, replyTextInput, replyBtn) {
  if (!db) return;

  const author = (replyAuthorInput.value || "").trim() || "Anonymous";
  const text = (replyTextInput.value || "").trim();

  if (!text) {
    alert("Please write a reply first!");
    return;
  }

  replyBtn.disabled = true;
  try {
    const repliesRef = ref(db, `comments/${getPostId()}/${commentId}/replies`);
    const newReplyRef = push(repliesRef);
    await set(newReplyRef, {
      author,
      text,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.error("Error posting reply:", error);
    alert("Unable to post reply. Please try again.");
  } finally {
    replyBtn.disabled = false;
  }
}

// Increment like/Amen count
async function likeComment(commentId) {
  if (!db) return;
  const likesRef = ref(db, `comments/${getPostId()}/${commentId}/likes`);
  try {
    await runTransaction(likesRef, (current) => (current || 0) + 1);
  } catch (error) {
    console.error("Error liking comment:", error);
  }
}

// Render a single comment + its replies
function createCommentElement(commentId, comment) {
  const box = document.createElement("div");
  box.className = "comment-item";

  const header = document.createElement("div");
  header.className = "comment-header";

  const authorEl = document.createElement("strong");
  authorEl.className = "comment-author";
  authorEl.textContent = comment.author || "Anonymous";

  const dateEl = document.createElement("small");
  dateEl.className = "comment-date";
  dateEl.textContent = formatDate(comment.createdAt);

  header.appendChild(authorEl);
  header.appendChild(dateEl);

  const textEl = document.createElement("p");
  textEl.className = "comment-text";
  textEl.textContent = comment.text;

  const actions = document.createElement("div");
  actions.className = "comment-actions";

  const likeBtn = document.createElement("button");
  likeBtn.type = "button";
  likeBtn.className = "comment-action-btn";
  likeBtn.textContent = `🙏 Amen (${comment.likes || 0})`;
  likeBtn.addEventListener("click", () => likeComment(commentId));

  const replyToggleBtn = document.createElement("button");
  replyToggleBtn.type = "button";
  replyToggleBtn.className = "comment-action-btn";
  replyToggleBtn.textContent = "Reply";

  actions.appendChild(likeBtn);
  actions.appendChild(replyToggleBtn);

  // Inline reply form (hidden by default)
  const replyForm = document.createElement("div");
  replyForm.className = "reply-form";
  replyForm.style.display = "none";

  const replyAuthor = document.createElement("input");
  replyAuthor.type = "text";
  replyAuthor.placeholder = "Your name (optional)";
  replyAuthor.maxLength = 60;

  const replyText = document.createElement("textarea");
  replyText.placeholder = "Write a reply...";
  replyText.maxLength = 500;
  replyText.rows = 2;

  const replySubmit = document.createElement("button");
  replySubmit.type = "button";
  replySubmit.textContent = "Post Reply";
  replySubmit.addEventListener("click", () =>
    addReply(commentId, replyAuthor, replyText, replySubmit),
  );

  replyForm.appendChild(replyAuthor);
  replyForm.appendChild(replyText);
  replyForm.appendChild(replySubmit);

  replyToggleBtn.addEventListener("click", () => {
    replyForm.style.display =
      replyForm.style.display === "none" ? "block" : "none";
  });

  box.appendChild(header);
  box.appendChild(textEl);
  box.appendChild(actions);
  box.appendChild(replyForm);

  // Render replies if any
  if (comment.replies) {
    const repliesContainer = document.createElement("div");
    repliesContainer.className = "comment-replies";
    Object.values(comment.replies)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
      .forEach((reply) => {
        const replyItem = document.createElement("div");
        replyItem.className = "reply-item";

        const rHeader = document.createElement("div");
        rHeader.className = "comment-header";

        const rAuthor = document.createElement("strong");
        rAuthor.textContent = reply.author || "Anonymous";

        const rDate = document.createElement("small");
        rDate.textContent = formatDate(reply.createdAt);

        rHeader.appendChild(rAuthor);
        rHeader.appendChild(rDate);

        const rText = document.createElement("p");
        rText.textContent = reply.text;

        replyItem.appendChild(rHeader);
        replyItem.appendChild(rText);
        repliesContainer.appendChild(replyItem);
      });
    box.appendChild(repliesContainer);
  }

  return box;
}

// Listen for comments on the current post
function loadComments() {
  const commentList = document.getElementById("commentList");
  const commentCount = document.getElementById("commentCount");
  if (!commentList) return;

  if (!db) {
    commentList.innerHTML =
      '<p class="comment-notice">Comments are not connected yet. Add your Firebase config in <code>script.js</code> to enable live comments.</p>';
    return;
  }

  const postCommentsRef = ref(db, `comments/${getPostId()}`);
  const commentsQuery = query(postCommentsRef, orderByChild("createdAt"));

  onValue(
    commentsQuery,
    (snapshot) => {
      commentList.innerHTML = "";

      if (!snapshot.exists()) {
        if (commentCount) commentCount.textContent = "(0)";
        commentList.innerHTML = "<p>Be the first to leave a comment!</p>";
        return;
      }

      const entries = [];
      snapshot.forEach((childSnapshot) => {
        entries.push({ id: childSnapshot.key, data: childSnapshot.val() });
      });

      if (commentCount) commentCount.textContent = `(${entries.length})`;

      entries.reverse().forEach(({ id, data }) => {
        commentList.appendChild(createCommentElement(id, data));
      });
    },
    (error) => {
      console.error("Error loading comments:", error);
      commentList.textContent = "Unable to load comments.";
    },
  );
}

function updateCharCount() {
  const input = document.getElementById("commentInput");
  const counter = document.getElementById("charCount");
  if (input && counter) {
    counter.textContent = `${input.value.length} / 1000`;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const postBtn = document.getElementById("postCommentBtn");
  const input = document.getElementById("commentInput");

  if (postBtn) postBtn.addEventListener("click", addComment);
  if (input) input.addEventListener("input", updateCharCount);

  loadComments();
});
// Connect button and load comments
document.addEventListener("DOMContentLoaded", () => {
  const postButton = document.getElementById("postCommentBtn");

  if (postButton) {
    postButton.addEventListener("click", addComment);
  }

  if (document.getElementById("commentList")) {
    loadComments();
  }
});

/* =================================
   INITIALIZE WEBSITE
================================= */

document.addEventListener("DOMContentLoaded", () => {
  loadSession();
});
