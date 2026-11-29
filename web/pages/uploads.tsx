import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  FileText,
  FileImage,
  File,
  Upload,
  Download,
  Eye,
  Plus,
  Search,
  Tag,
  CalendarDays,
  HeartPulse,
  Edit3,
  Trash2,
  Loader2,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  X,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import Head from "next/head";
import { toast } from "sonner";

import { supabase } from "@/lib/supabaseClient";
import { fetchUserFiles, uploadUserFile } from "@/lib/files";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

type FileRow = {
  id: string;
  filename: string;
  url: string;
  file_type: string;
  uploaded_at: string;
  tags?: string[];
};

const ITEMS_PER_PAGE = 50;

function getFileIcon(fileType: string) {
  if (fileType.startsWith("image/")) return FileImage;
  if (fileType === "application/pdf") return FileText;
  return File;
}

function getFileTypeLabel(fileType: string) {
  if (fileType === "application/pdf") return "PDF";

  if (fileType.startsWith("image/")) {
    return fileType.split("/")[1]?.toUpperCase() || "Image";
  }

  if (fileType.includes("word")) return "Word document";
  if (fileType.includes("spreadsheet")) return "Spreadsheet";

  return fileType.split("/").pop()?.replace(/[-_]/g, " ") || "File";
}

export default function DocumentsPage() {
  const [files, setFiles] = useState<FileRow[]>([]);
  const [totalDocuments, setTotalDocuments] = useState(0);
  const [search, setSearch] = useState("");

  const [uploading, setUploading] = useState(false);
  const [fileToUpload, setFileToUpload] = useState<File | null>(null);
  const [customFilename, setCustomFilename] = useState("");
  const [tagsInput, setTagsInput] = useState("");

  const [loadingFiles, setLoadingFiles] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);

  const [healthDialogOpen, setHealthDialogOpen] = useState(false);
  const [selectedForReport, setSelectedForReport] = useState<string[]>([]);
  const [reportProcessing, setReportProcessing] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);

  const [fileToDelete, setFileToDelete] = useState<string | null>(null);
  const [confirmDeleteDialogOpen, setConfirmDeleteDialogOpen] =
    useState(false);
  const [deleting, setDeleting] = useState(false);

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingFile, setEditingFile] = useState<FileRow | null>(null);
  const [editFilename, setEditFilename] = useState("");
  const [editTagsInput, setEditTagsInput] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const { refetch } = useQuery({
    queryKey: ["files", currentPage],
    queryFn: fetchFiles,
  });

  useEffect(() => {
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function subscribeToUserChannel() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (cancelled) return;

      if (!user) {
        void router.push("/auth/login");
        return;
      }

      channel = supabase.channel(`user-channel-${user.id}`, {
        config: { broadcast: { self: false } },
      });

      channel
        .on("broadcast", { event: "*" }, (payload) => {
          const message = payload?.payload?.message;

          if (typeof message === "string" && message.trim()) {
            toast.success(
              `${message.replace(/\./g, "")} from another device or tab.`,
            );
          }
        })
        .subscribe();
    }

    void subscribeToUserChannel();

    return () => {
      cancelled = true;

      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [router]);

  async function fetchFiles() {
    setLoadingFiles(true);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        toast.error("Please log in to view your documents.");
        void router.push("/auth/login");
        return true;
      }

      const docs = await fetchUserFiles(user.id, currentPage);
      setFiles(docs);

      const { count, error: countError } = await supabase
        .from("files")
        .select("id", { count: "exact", head: true })
        .eq("user_profile_id", user.id);

      if (countError) {
        console.error("Error fetching document count:", countError);
      } else {
        setTotalDocuments(count || 0);
      }

      return true;
    } catch (error) {
      console.error("Error fetching files:", error);
      toast.error("Failed to fetch your documents.");
      return false;
    } finally {
      setLoadingFiles(false);
    }
  }

  async function handleUpload() {
    if (!fileToUpload) return;

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      toast.error("Please log in to upload a document.");
      return;
    }

    setUploading(true);

    try {
      let fileToProcess = fileToUpload;

      if (customFilename.trim()) {
        fileToProcess = new window.File(
          [fileToUpload],
          customFilename.trim(),
          {
            type: fileToUpload.type,
          },
        );
      }

      const tags = tagsInput
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);

      await uploadUserFile(fileToProcess, user.id, tags);

      toast.success("Document uploaded successfully.");

      setFileToUpload(null);
      setCustomFilename("");
      setTagsInput("");
      setDialogOpen(false);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      await refetch();
    } catch (error) {
      console.error("Error uploading file:", error);
      toast.error("Failed to upload document.");
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(url: string, filename: string) {
    try {
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error("Unable to download file.");
      }

      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = blobUrl;
      link.download = filename;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      window.URL.revokeObjectURL(blobUrl);
    } catch (error) {
      console.error("Download error:", error);
      toast.error("Failed to download document.");
    }
  }

  async function handleDownloadAll() {
    if (files.length === 0) return;

    try {
      for (const file of files) {
        await handleDownload(file.url, file.filename);
      }
    } catch (error) {
      console.error("Error downloading documents:", error);
      toast.error("Some documents could not be downloaded.");
    }
  }

  function openEditDialog(file: FileRow) {
    setEditingFile(file);
    setEditFilename(file.filename);
    setEditTagsInput(file.tags?.join(", ") || "");
    setEditDialogOpen(true);
  }

  async function handleSaveEdit() {
    if (!editingFile || !editFilename.trim()) {
      toast.error("Please enter a filename.");
      return;
    }

    const newTags = editTagsInput
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);

    setSavingEdit(true);

    try {
      const { error } = await supabase
        .from("files")
        .update({
          filename: editFilename.trim(),
          tags: newTags,
        })
        .eq("id", editingFile.id);

      if (error) throw error;

      setFiles((previous) =>
        previous.map((file) =>
          file.id === editingFile.id
            ? {
                ...file,
                filename: editFilename.trim(),
                tags: newTags,
              }
            : file,
        ),
      );

      toast.success("Document details updated.");
      setEditDialogOpen(false);
      setEditingFile(null);
    } catch (error) {
      console.error("Error updating document:", error);
      toast.error("Failed to update document details.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete() {
    if (!fileToDelete) return;

    setDeleting(true);

    try {
      const { error } = await supabase
        .from("files")
        .delete()
        .eq("id", fileToDelete);

      if (error) throw error;

      toast.success("Document deleted successfully.");

      setFiles((previous) =>
        previous.filter((file) => file.id !== fileToDelete),
      );

      setTotalDocuments((previous) => Math.max(0, previous - 1));
      setConfirmDeleteDialogOpen(false);
      setFileToDelete(null);

      await refetch();
    } catch (error) {
      console.error("Error deleting document:", error);
      toast.error("Failed to delete document.");
    } finally {
      setDeleting(false);
    }
  }

  async function handleExportHealthReport() {
    if (selectedForReport.length === 0) {
      toast.error("Please select at least one document.");
      return;
    }

    setReportProcessing(true);

    try {
      const mergedPdf = await PDFDocument.create();
      const titlePage = mergedPdf.addPage();
      const { height } = titlePage.getSize();

      const font = await mergedPdf.embedFont(StandardFonts.HelveticaBold);

      titlePage.drawText("SymptomSync - Your Health Report", {
        x: 50,
        y: height - 4 * 24,
        size: 24,
        font,
        color: rgb(0.25, 0.37, 0.45),
      });

      titlePage.drawText(
        `Generated on ${format(new Date(), "MMMM d, yyyy")}`,
        {
          x: 50,
          y: height - 4 * 24 - 35,
          size: 11,
          font: await mergedPdf.embedFont(StandardFonts.Helvetica),
          color: rgb(0.4, 0.45, 0.48),
        },
      );

      for (const fileId of selectedForReport) {
        const file = files.find((item) => item.id === fileId);
        if (!file) continue;

        const extension = file.filename.split(".").pop()?.toLowerCase();

        const response = await fetch(file.url);

        if (!response.ok) {
          throw new Error(`Could not retrieve ${file.filename}`);
        }

        const arrayBuffer = await response.arrayBuffer();

        if (extension === "pdf") {
          const donorPdf = await PDFDocument.load(arrayBuffer);
          const pages = await mergedPdf.copyPages(
            donorPdf,
            donorPdf.getPageIndices(),
          );

          pages.forEach((page) => mergedPdf.addPage(page));
        } else if (["png", "jpg", "jpeg"].includes(extension || "")) {
          const image =
            extension === "png"
              ? await mergedPdf.embedPng(arrayBuffer)
              : await mergedPdf.embedJpg(arrayBuffer);

          const dimensions = image.scale(1);
          const imagePage = mergedPdf.addPage([
            dimensions.width,
            dimensions.height,
          ]);

          imagePage.drawImage(image, {
            x: 0,
            y: 0,
            width: dimensions.width,
            height: dimensions.height,
          });
        }
      }

      const pdfBytes = await mergedPdf.save();

      const pdfBlobData = new Uint8Array(pdfBytes.length);
      pdfBlobData.set(pdfBytes);

      const blob = new Blob([pdfBlobData.buffer], {
        type: "application/pdf",
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = "SymptomSync_Health_Report.pdf";

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      window.URL.revokeObjectURL(url);

      setHealthDialogOpen(false);
      setSelectedForReport([]);

      toast.success("Health report exported successfully.");
    } catch (error) {
      console.error("Error creating health report:", error);
      toast.error("Failed to export health report.");
    } finally {
      setReportProcessing(false);
    }
  }

  const filteredFiles = files.filter((file) =>
    file.filename.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const startIndex =
    totalDocuments > 0 ? (currentPage - 1) * ITEMS_PER_PAGE + 1 : 0;

  const endIndex = Math.min(currentPage * ITEMS_PER_PAGE, totalDocuments);

  const reportEligibleFiles = filteredFiles.filter(
    (file) =>
      file.file_type === "application/pdf" ||
      file.file_type.startsWith("image/"),
  );

  return (
    <>
      <Head>
        <title>SymptomSync | Your Documents</title>
        <meta
          name="description"
          content="View and manage your health documents."
        />
      </Head>

      <div className="min-h-screen bg-background text-foreground">
        <main className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:py-10">
          {/* Page header */}
          <div className="mb-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="mb-3 flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-secondary text-primary">
                    <FolderOpen size={19} />
                  </div>

                  <span className="text-sm font-semibold tracking-wide text-primary">
                    YOUR HEALTH RECORDS
                  </span>
                </div>

                <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                  Your documents
                </h1>

                <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
                  Keep your health documents organized and accessible in one
                  place.
                </p>
              </div>

              <Button
                onClick={() => setDialogOpen(true)}
                className="cursor-pointer h-11 rounded-full bg-primary px-5 text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
              >
                <Plus size={17} className="mr-2" />
                Upload document
              </Button>
            </div>
          </div>

          {/* Overview and actions */}
          <section className="mb-6 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
                  <FileText size={23} />
                </div>

                <div>
                  <p className="text-sm text-muted-foreground">
                    Documents in your library
                  </p>

                  <p className="mt-0.5 text-2xl font-semibold tabular-nums text-foreground">
                    {totalDocuments}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <Button
                  variant="outline"
                  onClick={handleDownloadAll}
                  disabled={files.length === 0 || loadingFiles}
                  className="cursor-pointer h-10 rounded-full border-border bg-background px-4 text-foreground hover:bg-secondary hover:text-foreground"
                >
                  <Download size={16} className="mr-2" />
                  Download this page
                </Button>

                <Button
                  variant="outline"
                  onClick={() => setHealthDialogOpen(true)}
                  disabled={reportEligibleFiles.length === 0}
                  className="cursor-pointer h-10 rounded-full border-border bg-background px-4 text-foreground hover:bg-secondary hover:text-foreground"
                >
                  <HeartPulse size={16} className="mr-2" />
                  Create health report
                </Button>
              </div>
            </div>
          </section>

          {/* Document library */}
          <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex flex-col gap-4 border-b border-border p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div>
                <h2 className="text-lg font-semibold text-card-foreground">
                  Document library
                </h2>

                <p className="mt-1 text-sm text-muted-foreground">
                  Browse, view, and manage your uploaded files.
                </p>
              </div>

              <div className="relative w-full sm:max-w-xs">
                <Search
                  size={17}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                />

                <Input
                  placeholder="Search documents..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="h-10 rounded-xl border-input bg-background pl-10 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-ring"
                />

                {search && (
                  <button
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            </div>

            {/* Column labels */}
            <div className="hidden grid-cols-[minmax(0,1fr)_140px_145px_130px] gap-4 border-b border-border bg-muted/40 px-6 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:grid">
              <span>Document</span>
              <span>File type</span>
              <span>Date added</span>
              <span className="text-right">Actions</span>
            </div>

            <div>
              {loadingFiles ? (
                <div className="flex min-h-[250px] flex-col items-center justify-center gap-3">
                  <Loader2 className="h-7 w-7 animate-spin text-primary" />

                  <p className="text-sm text-muted-foreground">
                    Loading your documents...
                  </p>
                </div>
              ) : filteredFiles.length === 0 ? (
                <div className="flex min-h-[300px] flex-col items-center justify-center px-6 py-12 text-center">
                  <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary text-primary">
                    {search ? (
                      <Search size={27} />
                    ) : (
                      <FolderOpen size={29} />
                    )}
                  </div>

                  <h3 className="text-lg font-semibold text-foreground">
                    {search ? "No matching documents" : "Your library is empty"}
                  </h3>

                  <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                    {search
                      ? "Try a different search term or clear your search to see your documents."
                      : "Upload health records, test results, or other important files to keep everything organized."}
                  </p>

                  {search ? (
                    <Button
                      variant="outline"
                      onClick={() => setSearch("")}
                      className="cursor-pointer mt-5 rounded-full border-border text-foreground hover:bg-secondary"
                    >
                      Clear search
                    </Button>
                  ) : (
                    <Button
                      onClick={() => setDialogOpen(true)}
                      className="cursor-pointer mt-5 rounded-full bg-primary px-5 text-primary-foreground hover:bg-primary/90"
                    >
                      <Upload size={16} className="mr-2" />
                      Upload your first document
                    </Button>
                  )}
                </div>
              ) : (
                <div>
                  {filteredFiles.map((file) => {
                    const FileIcon = getFileIcon(file.file_type);

                    return (
                      <div
                        key={file.id}
                        className="group grid grid-cols-1 gap-4 border-b border-border px-5 py-5 transition-colors last:border-b-0 hover:bg-muted/30 sm:px-6 md:grid-cols-[minmax(0,1fr)_140px_145px_130px] md:items-center"
                      >
                        {/* File name and tags */}
                        <div className="flex min-w-0 items-start gap-3">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
                            <FileIcon size={20} />
                          </div>

                          <div className="min-w-0 flex-1">
                            <button
                              onClick={() => router.push(`/files/${file.id}`)}
                              className="cursor-pointer max-w-full truncate text-left text-sm font-semibold text-foreground transition-colors hover:text-primary"
                            >
                              {file.filename}
                            </button>

                            {file.tags && file.tags.length > 0 ? (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {file.tags.map((tag, index) => (
                                  <span
                                    key={`${tag}-${index}`}
                                    className="inline-flex items-center gap-1 rounded-full bg-secondary/70 px-2.5 py-1 text-xs text-secondary-foreground"
                                  >
                                    <Tag size={11} />
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="mt-1 text-xs text-muted-foreground">
                                No tags added
                              </p>
                            )}

                            <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground md:hidden">
                              <CalendarDays size={13} />

                              {format(
                                new Date(file.uploaded_at),
                                "MMM d, yyyy",
                              )}

                              <span className="mx-1">·</span>

                              {getFileTypeLabel(file.file_type)}
                            </div>
                          </div>
                        </div>

                        {/* File type */}
                        <div className="hidden md:block">
                          <span className="inline-flex rounded-full bg-secondary/70 px-3 py-1.5 text-xs font-medium text-secondary-foreground">
                            {getFileTypeLabel(file.file_type)}
                          </span>
                        </div>

                        {/* Date */}
                        <div className="hidden items-center gap-2 text-sm text-muted-foreground md:flex">
                          <CalendarDays
                            size={15}
                            className="shrink-0 text-muted-foreground"
                          />

                          {format(
                            new Date(file.uploaded_at),
                            "MMM d, yyyy",
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex items-center justify-end gap-1 border-t border-border pt-3 md:border-0 md:pt-0">
                          <TooltipProvider delayDuration={300}>
                            <div className="flex items-center justify-end gap-1">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    onClick={() =>
                                      router.push(`/files/${file.id}`)
                                    }
                                    aria-label={`View ${file.filename}`}
                                    className="cursor-pointer flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-primary"
                                  >
                                    <Eye size={17} />
                                  </button>
                                </TooltipTrigger>

                                <TooltipContent>
                                  View document
                                </TooltipContent>
                              </Tooltip>

                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    onClick={() => openEditDialog(file)}
                                    aria-label={`Edit ${file.filename}`}
                                    className="cursor-pointer flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-primary"
                                  >
                                    <Edit3 size={16} />
                                  </button>
                                </TooltipTrigger>

                                <TooltipContent>
                                  Edit details
                                </TooltipContent>
                              </Tooltip>

                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    onClick={() =>
                                      handleDownload(file.url, file.filename)
                                    }
                                    aria-label={`Download ${file.filename}`}
                                    className="cursor-pointer flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-primary"
                                  >
                                    <Download size={17} />
                                  </button>
                                </TooltipTrigger>

                                <TooltipContent>
                                  Download
                                </TooltipContent>
                              </Tooltip>

                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    onClick={() => {
                                      setFileToDelete(file.id);
                                      setConfirmDeleteDialogOpen(true);
                                    }}
                                    aria-label={`Delete ${file.filename}`}
                                    className="cursor-pointer flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </TooltipTrigger>

                                <TooltipContent>
                                  Delete document
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          </TooltipProvider>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Pagination */}
              {!loadingFiles && totalDocuments > 0 && (
                <div className="flex flex-col gap-3 border-t border-border bg-muted/30 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                  <p className="text-sm text-muted-foreground">
                    Showing{" "}
                    <span className="font-medium text-foreground">
                      {startIndex}–{endIndex}
                    </span>{" "}
                    of{" "}
                    <span className="font-medium text-foreground">
                      {totalDocuments}
                    </span>{" "}
                    documents

                    {search && (
                      <span className="ml-1 text-muted-foreground">
                        · {filteredFiles.length} matching on this page
                      </span>
                    )}
                  </p>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={currentPage === 1}
                      onClick={() =>
                        setCurrentPage((previous) => previous - 1)
                      }
                      className="cursor-pointer h-9 rounded-full border-border bg-background px-4 text-foreground hover:bg-secondary"
                    >
                      <ChevronLeft size={16} className="mr-1" />
                      Previous
                    </Button>

                    <span className="px-2 text-xs font-medium text-muted-foreground">
                      Page {currentPage}
                    </span>

                    <Button
                      variant="outline"
                      size="sm"
                      disabled={endIndex >= totalDocuments}
                      onClick={() =>
                        setCurrentPage((previous) => previous + 1)
                      }
                      className="cursor-pointer h-9 rounded-full border-border bg-background px-4 text-foreground hover:bg-secondary"
                    >
                      Next
                      <ChevronRight size={16} className="ml-1" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </section>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            Your health documents, organized in one place.
          </p>
        </main>
      </div>

      {/* Upload document dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);

          if (!open && !uploading) {
            setFileToUpload(null);
            setCustomFilename("");
            setTagsInput("");

            if (fileInputRef.current) {
              fileInputRef.current.value = "";
            }
          }
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)] max-w-lg rounded-2xl border-border bg-card p-6 text-card-foreground">
          <DialogHeader>
            <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-primary">
              <Upload size={20} />
            </div>

            <DialogTitle className="text-xl font-semibold text-card-foreground">
              Upload a document
            </DialogTitle>

            <DialogDescription className="text-sm leading-6 text-muted-foreground">
              Add a health document to your personal library. You can give it
              a custom name and add tags to help keep it organized.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-5 space-y-5">
            <div>
              <label className="mb-2 block text-sm font-medium text-foreground">
                Choose a file
              </label>

              <input
                ref={fileInputRef}
                type="file"
                onChange={(event) =>
                  setFileToUpload(event.target.files?.[0] || null)
                }
                className="block w-full cursor-pointer rounded-xl border border-input bg-background text-sm text-foreground file:mr-4 file:cursor-pointer file:border-0 file:bg-secondary file:px-4 file:py-3 file:text-sm file:font-medium file:text-secondary-foreground hover:file:bg-secondary/80"
              />

              {fileToUpload && (
                <div className="mt-2 flex items-center gap-2 text-xs text-primary">
                  <FileText size={14} />
                  <span className="truncate">{fileToUpload.name}</span>
                </div>
              )}
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-foreground">
                Custom filename
                <span className="ml-1 font-normal text-muted-foreground">
                  (optional)
                </span>
              </label>

              <Input
                placeholder="e.g. Annual blood work"
                value={customFilename}
                onChange={(event) => setCustomFilename(event.target.value)}
                className="h-11 rounded-xl border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-ring"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-foreground">
                Tags
                <span className="ml-1 font-normal text-muted-foreground">
                  (optional)
                </span>
              </label>

              <Input
                placeholder="e.g. blood work, annual checkup"
                value={tagsInput}
                onChange={(event) => setTagsInput(event.target.value)}
                className="h-11 rounded-xl border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-ring"
              />

              <p className="mt-1.5 text-xs text-muted-foreground">
                Separate multiple tags with commas.
              </p>
            </div>
          </div>

          <DialogFooter className="mt-6 flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={uploading}
              className="cursor-pointer h-10 rounded-full border-border bg-background px-5 text-foreground hover:bg-secondary"
            >
              Cancel
            </Button>

            <Button
              onClick={handleUpload}
              disabled={!fileToUpload || uploading}
              className="cursor-pointer h-10 rounded-full bg-primary px-5 text-primary-foreground hover:bg-primary/90"
            >
              {uploading ? (
                <>
                  <Loader2 size={16} className="mr-2 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload size={16} className="mr-2" />
                  Upload document
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Export health report dialog */}
      <Dialog open={healthDialogOpen} onOpenChange={setHealthDialogOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-lg rounded-2xl border-border bg-card p-6 text-card-foreground">
          <DialogHeader>
            <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-primary">
              <HeartPulse size={21} />
            </div>

            <DialogTitle className="text-xl font-semibold text-card-foreground">
              Create a health report
            </DialogTitle>

            <DialogDescription className="text-sm leading-6 text-muted-foreground">
              Select the PDF and image documents you would like to combine into
              one downloadable report.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 max-h-64 space-y-2 overflow-y-auto pr-1">
            {reportEligibleFiles.length > 0 ? (
              reportEligibleFiles.map((file) => {
                const checked = selectedForReport.includes(file.id);

                return (
                  <label
                    key={file.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors ${
                      checked
                        ? "border-primary/40 bg-secondary"
                        : "border-border bg-background hover:bg-muted/50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) => {
                        setSelectedForReport((previous) =>
                          event.target.checked
                            ? [...previous, file.id]
                            : previous.filter((id) => id !== file.id),
                        );
                      }}
                      className="h-4 w-4 accent-primary"
                    />

                    <FileText
                      size={18}
                      className="shrink-0 text-primary"
                    />

                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                      {file.filename}
                    </span>

                    <span className="shrink-0 text-xs text-muted-foreground">
                      {getFileTypeLabel(file.file_type)}
                    </span>
                  </label>
                );
              })
            ) : (
              <p className="rounded-xl bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground">
                No PDF or image documents are available on this page.
              </p>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            {selectedForReport.length} document
            {selectedForReport.length === 1 ? "" : "s"} selected
          </p>

          <DialogFooter className="mt-4 flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={() => setHealthDialogOpen(false)}
              disabled={reportProcessing}
              className="cursor-pointer h-10 rounded-full border-border bg-background px-5 text-foreground hover:bg-secondary"
            >
              Cancel
            </Button>

            <Button
              onClick={handleExportHealthReport}
              disabled={reportProcessing || selectedForReport.length === 0}
              className="cursor-pointer h-10 rounded-full bg-primary px-5 text-primary-foreground hover:bg-primary/90"
            >
              {reportProcessing ? (
                <>
                  <Loader2 size={16} className="mr-2 animate-spin" />
                  Creating report...
                </>
              ) : (
                <>
                  <Download size={16} className="mr-2" />
                  Export report
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit document dialog */}
      <Dialog
        open={editDialogOpen}
        onOpenChange={(open) => {
          setEditDialogOpen(open);

          if (!open) {
            setEditingFile(null);
            setEditFilename("");
            setEditTagsInput("");
          }
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl border-border bg-card p-6 text-card-foreground">
          <DialogHeader>
            <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-primary">
              <Edit3 size={19} />
            </div>

            <DialogTitle className="text-xl font-semibold text-card-foreground">
              Edit document details
            </DialogTitle>

            <DialogDescription className="text-sm leading-6 text-muted-foreground">
              Update the name or tags associated with this document.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-5 space-y-5">
            <div>
              <label className="mb-2 block text-sm font-medium text-foreground">
                Filename
              </label>

              <Input
                value={editFilename}
                onChange={(event) => setEditFilename(event.target.value)}
                placeholder="Document filename"
                className="h-11 rounded-xl border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-ring"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-foreground">
                Tags
              </label>

              <Input
                value={editTagsInput}
                onChange={(event) => setEditTagsInput(event.target.value)}
                placeholder="e.g. lab results, checkup"
                className="h-11 rounded-xl border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-ring"
              />

              <p className="mt-1.5 text-xs text-muted-foreground">
                Separate multiple tags with commas.
              </p>
            </div>
          </div>

          <DialogFooter className="mt-6 flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={() => setEditDialogOpen(false)}
              disabled={savingEdit}
              className="cursor-pointer h-10 rounded-full border-border bg-background px-5 text-foreground hover:bg-secondary"
            >
              Cancel
            </Button>

            <Button
              onClick={handleSaveEdit}
              disabled={savingEdit || !editFilename.trim()}
              className="cursor-pointer h-10 rounded-full bg-primary px-5 text-primary-foreground hover:bg-primary/90"
            >
              {savingEdit ? (
                <>
                  <Loader2 size={16} className="mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save changes"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation dialog */}
      <Dialog
        open={confirmDeleteDialogOpen}
        onOpenChange={(open) => {
          if (!deleting) {
            setConfirmDeleteDialogOpen(open);

            if (!open) {
              setFileToDelete(null);
            }
          }
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-2xl border-border bg-card p-6 text-card-foreground">
          <DialogHeader>
            <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <Trash2 size={19} />
            </div>

            <DialogTitle className="text-xl font-semibold text-card-foreground">
              Delete this document?
            </DialogTitle>

            <DialogDescription className="text-sm leading-6 text-muted-foreground">
              This will remove the document from your library. This action
              cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="mt-5 flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={() => {
                setConfirmDeleteDialogOpen(false);
                setFileToDelete(null);
              }}
              disabled={deleting}
              className="cursor-pointer h-10 rounded-full border-border bg-background px-5 text-foreground hover:bg-secondary"
            >
              Cancel
            </Button>

            <Button
              onClick={handleDelete}
              disabled={deleting}
              variant="destructive"
              className="cursor-pointer h-10 rounded-full px-5"
            >
              {deleting ? (
                <>
                  <Loader2 size={16} className="mr-2 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete document"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}