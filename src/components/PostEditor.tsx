"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { deletePostAction, savePostAction } from "@/app/admin/actions";
import { dateParts } from "@/lib/format";
import type { Post } from "@/lib/posts";

const toLocalInput = (iso: string | null): string => {
  if (!iso) return "";
  const { year, month, day } = dateParts(iso);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
  return `${year}-${month}-${day}T${time}`;
};

const MESSAGES: Record<string, string> = {
  slug: "slug 只能是小写字母、数字和连字符。",
  "slug-taken": "这个 slug 已经被占用了。",
  title: "标题不能为空。",
  status: "状态不合法。",
  db: "保存失败，请重试。输入已保留。",
  date: "请输入有效的发布时间。",
  file: "没有选择文件。",
  "file-type": "只接受 8 MB 以内的 PNG、JPG、GIF、WebP 或 AVIF 图片。",
  unauthorized: "登录已过期，请重新登录。",
};

export default function PostEditor({
  ink, viewHref,
  post,
  initialHtml = "",
  notice,
}: {
  ink: boolean;
  viewHref?: string;
  post: Pick<Post, "id" | "slug" | "title" | "body" | "status" | "tags" | "description" | "publishedAt"> | null;
  initialHtml?: string;
  notice?: string;
}) {
  const [body, setBody] = useState(post?.body ?? "");
  const [title, setTitle] = useState(post?.title ?? "");
  const router = useRouter();
  const [preview, setPreview] = useState(initialHtml);
  const [previewError, setPreviewError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [metaDirty, setMetaDirty] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);
  const unchanged = body === (post?.body ?? "") && title === (post?.title ?? "");
  const isDirty = !unchanged || metaDirty;
  const [status, setStatus] = useState<string>("");
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!confirmDelete || deleting) return;
    const timer = window.setTimeout(() => setConfirmDelete(false), 5000);
    return () => window.clearTimeout(timer);
  }, [confirmDelete, deleting]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        formRef.current?.requestSubmit();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!isDirty || saving || deleting) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty, saving, deleting]);

  const insert = useCallback((snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setBody((current) => `${current}${snippet}`);
      return;
    }
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    setBody((current) => `${current.slice(0, start)}${snippet}${current.slice(end)}`);
    requestAnimationFrame(() => {
      el.focus();
      const caret = start + snippet.length;
      el.setSelectionRange(caret, caret);
    });
  }, []);

  const upload = useCallback(
    async (file: File) => {
      setStatus("正在上传图片…");
      const data = new FormData();
      data.append("file", file);
      try {
        const response = await fetch("/api/admin/upload", { method: "POST", body: data });
        const payload = await response.json() as { url?: string; error?: string };
        if (!response.ok || !payload.url) {
          setStatus(MESSAGES[payload.error ?? ""] ?? "上传失败，请重试。");
          return;
        }
        insert(`![](${payload.url})\n`);
        setStatus("图片已插入正文。");
      } catch {
        setStatus("上传失败，请检查连接后重试。");
      }
    },
    [insert],
  );

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const file = Array.from(event.clipboardData.files).find((item) => item.type.startsWith("image/"));
    if (!file) return;
    event.preventDefault();
    void upload(file);
  };

  const handleDrop = (event: React.DragEvent<HTMLTextAreaElement>) => {
    setDraggingFile(false);
    const file = Array.from(event.dataTransfer.files).find((item) => item.type.startsWith("image/"));
    if (!file) return;
    event.preventDefault();
    void upload(file);
  };

  const handleFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void upload(file);
    event.target.value = "";
  };

  useEffect(() => {
    setPreviewError("");
    if (unchanged) {
      setPreview(initialHtml);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/admin/preview", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ markdown: body, title }),
          signal: controller.signal,
        });
        if (response.status === 401) { setPreviewError(MESSAGES.unauthorized); return; }
        if (!response.ok) throw new Error();
        const { html } = await response.json() as { html: string };
        if (!controller.signal.aborted) setPreview(html);
      } catch {
        if (!controller.signal.aborted) setPreviewError("预览更新失败，保留上次预览。");
      }
    }, 400);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [body, title, unchanged, initialHtml]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveError("");
    try {
      const result = await savePostAction(new FormData(event.currentTarget));
      if ("error" in result) setSaveError(MESSAGES[result.error] ?? MESSAGES.db);
      else {
        setMetaDirty(false);
        router.replace(`/admin/posts/${result.id}?saved=1`);
        router.refresh();
      }
    } catch {
      setSaveError("未能确认保存结果，请检查连接。输入已保留。");
    } finally {
      setSaving(false);
    }
  }

  const titleField = (
    <div className={ink ? "field" : "field editor-title-field"}>
      <label htmlFor="title">标题</label>
      <input
        id="title"
        name="title"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder={ink ? undefined : "输入笔记标题…"}
        required
      />
    </div>
  );

  const slugField = (
    <div className="field">
      <label htmlFor="slug">{ink ? "Slug（地址最后一段）" : "Slug"}</label>
      <input id="slug" name="slug" defaultValue={post?.slug ?? ""} placeholder="es16" required />
    </div>
  );

  const statusField = (
    <div className="field">
      <label htmlFor="status">状态</label>
      <select id="status" name="status" defaultValue={post?.status ?? "draft"}>
        <option value="draft">草稿</option>
        <option value="published">已发布</option>
        <option value="private">{ink ? "私有笔记（加密存库，仅自己可见）" : "私有笔记"}</option>
      </select>
    </div>
  );

  const publishedField = (
    <div className="field">
      <label htmlFor="publishedAt">{ink ? "发布时间（东八区）" : "发布时间"}</label>
      <input
        id="publishedAt"
        name="publishedAt"
        type="datetime-local"
        defaultValue={toLocalInput(post?.publishedAt ?? null)}
      />
    </div>
  );

  const tagsField = (
    <div className="field">
      <label htmlFor="tags">{ink ? "标签（逗号分隔）" : "标签"}</label>
      <input
        id="tags"
        name="tags"
        defaultValue={post?.tags.join(", ") ?? ""}
        placeholder="front-end, javascript"
      />
    </div>
  );

  const descriptionField = (
    <div className="field">
      <label htmlFor="description">{ink ? "摘要（列表和 SEO 用）" : "摘要"}</label>
      <input
        id="description"
        name="description"
        defaultValue={post?.description ?? ""}
        placeholder={ink ? undefined : "可选"}
      />
    </div>
  );

  const panes = (
    <div className="editor">
      <div className="editor__pane">
        <div className="editor__bar">
          {ink ? <span>正文（Markdown）</span> : <label htmlFor="body">{`Markdown · ${body.length} 字`}</label>}
          <button
            className="button button--ghost button--sm"
            type="button"
            onClick={() => fileRef.current?.click()}
          >
            插入图片
          </button>
          <input
            ref={fileRef}
            type="file"
            aria-label={ink ? undefined : "选择图片"}
            tabIndex={ink ? undefined : -1}
            accept="image/*"
            onChange={handleFile}
            hidden={!ink}
            className={ink ? undefined : "sr-only"}
            style={ink ? { display: "none" } : undefined}
          />
        </div>
        <textarea
          ref={textareaRef}
          id="body"
          name="body"
          value={body}
          className={draggingFile ? "is-dragging" : undefined}
          onChange={(event) => setBody(event.target.value)}
          onPaste={handlePaste}
          onDragOver={(event) => {
            if (Array.from(event.dataTransfer.types).includes("Files")) {
              event.preventDefault();
              setDraggingFile(true);
            }
          }}
          onDragLeave={() => setDraggingFile(false)}
          onDrop={handleDrop}
          placeholder={ink ? "支持 Markdown 与 HTML；可直接粘贴或拖入图片上传（Ctrl/⌘+S 保存）" : "撰写正文，支持粘贴或拖入图片上传（Ctrl/⌘+S 保存）…"}
        />
      </div>

      <div className="editor__pane">
        <div className="editor__bar">
          <span>预览</span>
        </div>
        {previewError && <p className="error" role="status">{previewError}</p>}
        <div className="editor__preview prose">
          {preview.trim() ? (
            <div dangerouslySetInnerHTML={{ __html: preview }} />
          ) : (
            <p className="muted">{ink ? "还没有内容。" : "空白画布。"}</p>
          )}
        </div>
      </div>
    </div>
  );

  const messages = (
    <>
      {notice && <p className="notice">{notice}</p>}
      {saveError && <p className="error" role="alert">{saveError}</p>}
      {status && <p className="notice" role="status">{status}</p>}
      {[saveError, status, previewError].includes(MESSAGES.unauthorized) && (
        <a href="/admin/login" target="_blank" rel="noopener noreferrer">在新标签页登录</a>
      )}
    </>
  );

  const deleteForm = post && (
    confirmDelete ? (
      <form
        action={deletePostAction}
        onSubmit={() => setDeleting(true)}
        className="delete-confirm"
      >
        <input type="hidden" name="id" value={post.id} />
        <input type="hidden" name="confirm" value="yes" />
        <span className="delete-confirm__hint" role="status">不可恢复：</span>
        <button className="button button--danger button--sm" type="submit" disabled={deleting}>
          {deleting ? "删除中…" : "确认永久删除"}
        </button>
        <button
          className="button button--ghost button--sm"
          type="button"
          onClick={() => setConfirmDelete(false)}
          disabled={deleting}
        >
          取消
        </button>
      </form>
    ) : (
      <button
        className={ink ? "button button--ghost" : "button button--danger-ghost"}
        type="button"
        onClick={() => setConfirmDelete(true)}
      >
        {ink ? "删除" : "删除笔记"}
      </button>
    )
  );

  if (ink) {
    return (
      <div style={{ display: "grid", gap: "1.2rem" }}>
        {messages}
        <form
          ref={formRef}
          id="post-editor-form"
          onSubmit={save}
          onChange={(event) => {
            const target = event.target as HTMLElement;
            if (target.id !== "body" && target.id !== "title") {
              setMetaDirty(true);
            }
          }}
        >
          {post && <input type="hidden" name="id" value={post.id} />}
          {titleField}
          <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
            {slugField}
            {statusField}
            {publishedField}
          </div>
          {descriptionField}
          {tagsField}
          {panes}
          <div className="admin-bar" style={{ marginTop: "1.2rem" }}>
            <button className="button" type="submit" disabled={saving}>
              {saving ? "保存中…" : post ? "保存" : "创建"}
            </button>
            {post && viewHref && (
              <Link className="button button--ghost" href={viewHref}>
                查看
              </Link>
            )}
          </div>
        </form>
        {post && (
          <div className="admin-bar" style={{ borderTop: "1px solid var(--border)", paddingTop: "1rem" }}>
            <div style={{ marginLeft: "auto" }}>{deleteForm}</div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="editor-studio">
      {messages}
      <form
        ref={formRef}
        id="post-editor-form"
        onSubmit={save}
        className="editor-form"
        onChange={(event) => {
          const target = event.target as HTMLElement;
          if (target.id !== "body" && target.id !== "title") {
            setMetaDirty(true);
          }
        }}
      >
        {post && <input type="hidden" name="id" value={post.id} />}
        {titleField}
        <div className="editor-meta-grid">
          {slugField}
          {statusField}
          {publishedField}
          {tagsField}
        </div>
        {descriptionField}
        {panes}
      </form>

      <div className="editor-actions">
        <div className="editor-actions__left">
          <button form="post-editor-form" className="button button--primary" type="submit" disabled={saving}>
            {saving ? "保存中…" : post ? "保存更改" : "创建笔记"}
          </button>
        </div>
        {deleteForm}
      </div>
    </div>
  );
}
