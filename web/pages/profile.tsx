import { useState, useEffect, useRef, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/router";
import { useQuery } from "@tanstack/react-query";
import Head from "next/head";
import {
  Avatar,
  AvatarImage,
  AvatarFallback,
} from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  User,
  Trash2,
  Edit,
  UploadCloud,
  Tag,
  CalendarDays,
  Loader2,
  Mail,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import {
  getCurrentProfile,
  updateProfile,
  uploadAvatar,
  removeAvatar,
  type Profile,
} from "@/lib/profile";
import { supabase } from "@/lib/supabaseClient";

export default function ProfilePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fullName, setFullName] = useState("");
  const [conditionTags, setConditionTags] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);

  // Load the signed-in user's profile.
  const {
    data: profile,
    isLoading: loading,
    error: profileError,
    refetch: refetchProfile,
  } = useQuery<Profile | null>({
    queryKey: ["profile"],
    queryFn: async () => {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        await router.push("/auth/login");
        return null;
      }

      const data = await getCurrentProfile();

      if (!data) {
        await router.push("/auth/login");
        return null;
      }

      return data;
    },
  });

  // Keep the edit form synchronized with the loaded profile.
  useEffect(() => {
    if (!profile) return;

    setFullName(profile.full_name || "");
    setConditionTags((profile.condition_tags || []).join(", "));
  }, [profile]);

  // Generate and clean up the avatar preview URL.
  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview(null);
      return;
    }

    const previewUrl = URL.createObjectURL(avatarFile);
    setAvatarPreview(previewUrl);

    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [avatarFile]);

  // Subscribe to user-specific notifications.
  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    async function subscribeToUserChannel() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (cancelled) return;

        if (!user) {
          await router.push("/auth/login");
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
                `Notification: ${message.replace(/\./g, "")} from another device or tab.`,
              );
            }
          })
          .subscribe((status) => {
            if (status === "CHANNEL_ERROR") {
              console.error("User-specific notification channel error.");
            }
          });
      } catch (error) {
        console.error("Error subscribing to notifications:", error);
      }
    }

    void subscribeToUserChannel();

    return () => {
      cancelled = true;

      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [router]);

  // Reset the edit form to the saved profile values.
  function resetEditForm() {
    if (!profile) return;

    setFullName(profile.full_name || "");
    setConditionTags((profile.condition_tags || []).join(", "));
    setAvatarFile(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleDialogChange(open: boolean) {
    if (profileLoading) return;

    setEditDialogOpen(open);

    if (!open) {
      resetEditForm();
    }
  }

  // Handle avatar selection.
  function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file.");
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be smaller than 5MB.");
      event.target.value = "";
      return;
    }

    setAvatarFile(file);
  }

  // Update profile information.
  async function handleUpdateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!profile) return;

    if (!fullName.trim()) {
      toast.error("Please enter your full name.");
      return;
    }

    setProfileLoading(true);

    try {
      let avatarUrl = profile.avatar_url || null;

      if (avatarFile) {
        avatarUrl = await uploadAvatar(avatarFile);
      }

      const tagsArray = conditionTags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);

      const updatedProfile = await updateProfile({
        full_name: fullName.trim(),
        avatar_url: avatarUrl,
        condition_tags: tagsArray,
      });

      if (!updatedProfile) {
        toast.error("Failed to update your profile. Please try again.");
        return;
      }

      await refetchProfile();

      setAvatarFile(null);
      setEditDialogOpen(false);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      toast.success("Profile updated successfully!");
    } catch (error: unknown) {
      toast.error(
        "Error updating profile: " +
          (error instanceof Error ? error.message : "Please try again."),
      );
    } finally {
      setProfileLoading(false);
    }
  }

  // Remove the current profile photo.
  async function handleRemoveAvatar() {
    if (!profile?.avatar_url) return;

    setProfileLoading(true);

    try {
      await removeAvatar();

      const updatedProfile = await updateProfile({
        full_name: profile.full_name || "",
        avatar_url: null,
        condition_tags: profile.condition_tags || [],
      });

      if (!updatedProfile) {
        toast.error("Failed to remove profile photo. Please try again.");
        return;
      }

      setAvatarFile(null);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      await refetchProfile();

      toast.success("Profile photo removed.");
    } catch (error: unknown) {
      toast.error(
        "Error removing avatar: " +
          (error instanceof Error ? error.message : "Please try again."),
      );
    } finally {
      setProfileLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-9 w-9 animate-spin text-primary" />
      </div>
    );
  }

  if (profileError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-5 text-foreground">
        <div className="max-w-md text-center">
          <h1 className="text-xl font-semibold">Unable to load your profile</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Something went wrong while retrieving your account information.
          </p>
          <Button
            onClick={() => void refetchProfile()}
            className="cursor-pointer mt-5 rounded-full"
          >
            Try again
          </Button>
        </div>
      </main>
    );
  }

  if (!profile) return null;

  const displayName = profile.full_name || "Your Profile";

  const initials = (profile.full_name || profile.email || "U")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const joinedDate = profile.created_at
    ? new Date(profile.created_at).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "Not available";

  return (
    <>
      <Head>
        <title>SymptomSync | Your Profile</title>
        <meta
          name="description"
          content="View and manage your SymptomSync profile."
        />
      </Head>

      <main className="min-h-screen bg-background text-foreground">
        <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-12">
          {/* Page heading */}
          <div className="mb-9">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[2px] text-primary">
              Account settings
            </p>

            <h1 className="text-3xl font-semibold tracking-[-1.3px] sm:text-4xl">
              Your profile
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
              Manage your personal information and the details associated
              with your account.
            </p>
          </div>

          {/* Profile overview */}
          <section className="overflow-hidden rounded-[26px] border border-border bg-card shadow-sm">
            {/* Profile banner */}
            <div className="h-28 bg-secondary sm:h-36">
              <div className="flex h-full items-center justify-end px-6">
                <span className="text-xs font-medium tracking-wide text-muted-foreground">
                  PERSONAL PROFILE
                </span>
              </div>
            </div>

            <div className="px-6 pb-7 sm:px-9 sm:pb-9">
              <div className="-mt-12 flex flex-col gap-5 sm:-mt-14 sm:flex-row sm:items-end sm:justify-between">
                {/* Avatar and name */}
                <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-end">
                  <Avatar className="h-24 w-24 border-4 border-card bg-secondary shadow-sm sm:h-28 sm:w-28">
                    {profile.avatar_url ? (
                      <AvatarImage
                        src={profile.avatar_url}
                        alt={displayName}
                      />
                    ) : (
                      <AvatarFallback className="bg-secondary text-secondary-foreground">
                        <span className="text-2xl font-semibold">
                          {initials}
                        </span>
                      </AvatarFallback>
                    )}
                  </Avatar>

                  <div className="min-w-0 pb-1">
                    <h2 className="max-w-full truncate text-2xl font-semibold tracking-[-0.8px] sm:text-3xl">
                      {displayName}
                    </h2>

                    <p className="mt-1 break-all text-sm text-muted-foreground">
                      {profile.email}
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={() => setEditDialogOpen(true)}
                  className="cursor-pointer h-10 w-full rounded-full px-5 text-sm font-medium sm:mb-1 sm:w-auto"
                >
                  <Edit className="mr-2 h-4 w-4" />
                  Edit profile
                </Button>
              </div>

              <div className="my-8 border-t border-border" />

              {/* Profile details */}
              <div>
                <div className="mb-5">
                  <h3 className="text-base font-semibold tracking-tight">
                    Personal information
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Your account details and profile information.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {/* Email */}
                  <div className="flex items-start gap-4 rounded-2xl border border-border bg-muted/40 p-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                      <Mail size={19} />
                    </div>

                    <div className="min-w-0">
                      <p className="text-xs font-medium text-muted-foreground">
                        Email address
                      </p>
                      <p className="mt-1 break-all text-sm font-medium">
                        {profile.email}
                      </p>
                    </div>
                  </div>

                  {/* Join date */}
                  <div className="flex items-start gap-4 rounded-2xl border border-border bg-muted/40 p-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                      <CalendarDays size={19} />
                    </div>

                    <div>
                      <p className="text-xs font-medium text-muted-foreground">
                        Member since
                      </p>
                      <p className="mt-1 text-sm font-medium">
                        {joinedDate}
                      </p>
                    </div>
                  </div>

                  {/* Full name */}
                  <div className="flex items-start gap-4 rounded-2xl border border-border bg-muted/40 p-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                      <UserRound size={19} />
                    </div>

                    <div className="min-w-0">
                      <p className="text-xs font-medium text-muted-foreground">
                        Full name
                      </p>
                      <p className="mt-1 truncate text-sm font-medium">
                        {profile.full_name || "Not provided"}
                      </p>
                    </div>
                  </div>

                  {/* Profile status */}
                  <div className="flex items-start gap-4 rounded-2xl border border-border bg-muted/40 p-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                      <User size={19} />
                    </div>

                    <div>
                      <p className="text-xs font-medium text-muted-foreground">
                        Account
                      </p>
                      <p className="mt-1 text-sm font-medium">
                        Active profile
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Health conditions */}
              <div className="mt-9 border-t border-border pt-7">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold tracking-tight">
                      Health conditions
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Conditions you have added to your profile.
                    </p>
                  </div>

                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                    <Tag size={19} />
                  </div>
                </div>

                {profile.condition_tags && profile.condition_tags.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {profile.condition_tags.map((tag, index) => (
                      <span
                        key={`${tag}-${index}`}
                        className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary px-4 py-2 text-sm font-medium text-secondary-foreground"
                      >
                        <Tag size={14} />
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-border bg-muted/30 px-5 py-7 text-center">
                    <Tag className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />

                    <p className="text-sm font-medium">
                      No conditions added yet
                    </p>

                    <p className="mt-1 text-xs text-muted-foreground">
                      You can add health conditions when editing your profile.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Edit profile dialog */}
          <Dialog
            open={editDialogOpen}
            onOpenChange={handleDialogChange}
          >
            <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-[24px] border border-border bg-card p-6 shadow-xl sm:max-w-lg sm:p-8">
              <DialogHeader>
                <p className="text-xs font-semibold uppercase tracking-[2px] text-primary">
                  Account settings
                </p>

                <DialogTitle className="text-2xl font-semibold tracking-tight">
                  Edit your profile
                </DialogTitle>

                <DialogDescription className="text-sm leading-6 text-muted-foreground">
                  Update your personal information and profile photo.
                </DialogDescription>
              </DialogHeader>

              <form
                onSubmit={handleUpdateProfile}
                className="mt-5 space-y-6"
              >
                {/* Avatar editor */}
                <div className="rounded-2xl border border-border bg-muted/30 p-4">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                    <Avatar className="h-20 w-20 border border-border">
                      {avatarPreview || profile.avatar_url ? (
                        <AvatarImage
                          src={avatarPreview || profile.avatar_url || ""}
                          alt="Profile preview"
                        />
                      ) : (
                        <AvatarFallback className="bg-secondary text-secondary-foreground">
                          <span className="text-xl font-semibold">
                            {initials}
                          </span>
                        </AvatarFallback>
                      )}
                    </Avatar>

                    <div className="min-w-0 flex-1">
                      <Label
                        htmlFor="avatar"
                        className="mb-2 block text-sm font-semibold"
                      >
                        Profile photo
                      </Label>

                      <Input
                        ref={fileInputRef}
                        id="avatar"
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarChange}
                        disabled={profileLoading}
                        className="h-auto cursor-pointer rounded-xl border-input bg-background p-2 text-xs text-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-xs file:font-semibold file:text-secondary-foreground hover:file:bg-accent"
                      />

                      <p className="mt-2 text-xs text-muted-foreground">
                        JPG, PNG, or another image format. Maximum 5MB.
                      </p>
                    </div>
                  </div>

                  {profile.avatar_url && !avatarFile && (
                    <button
                      type="button"
                      disabled={profileLoading}
                      onClick={handleRemoveAvatar}
                      className="cursor-pointer mt-4 inline-flex items-center gap-2 text-xs font-medium text-destructive transition-colors hover:opacity-80 disabled:opacity-50"
                    >
                      <Trash2 size={14} />
                      Remove profile photo
                    </button>
                  )}

                  {avatarFile && (
                    <button
                      type="button"
                      disabled={profileLoading}
                      onClick={() => {
                        setAvatarFile(null);
                        if (fileInputRef.current) {
                          fileInputRef.current.value = "";
                        }
                      }}
                      className="cursor-pointer mt-4 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                    >
                      Remove selected image
                    </button>
                  )}
                </div>

                {/* Name */}
                <div>
                  <Label
                    htmlFor="fullName"
                    className="mb-2 block text-sm font-medium"
                  >
                    Full name
                  </Label>

                  <Input
                    id="fullName"
                    type="text"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Enter your full name"
                    disabled={profileLoading}
                    className="h-11 rounded-xl border-input bg-background px-4 text-sm focus-visible:ring-ring"
                  />
                </div>

                {/* Conditions */}
                <div>
                  <Label
                    htmlFor="conditionTags"
                    className="mb-2 block text-sm font-medium"
                  >
                    Health conditions
                  </Label>

                  <Input
                    id="conditionTags"
                    type="text"
                    value={conditionTags}
                    onChange={(event) => setConditionTags(event.target.value)}
                    placeholder="e.g., Asthma, Diabetes"
                    disabled={profileLoading}
                    className="h-11 rounded-xl border-input bg-background px-4 text-sm focus-visible:ring-ring"
                  />

                  <p className="mt-2 text-xs text-muted-foreground">
                    Separate multiple conditions with commas.
                  </p>
                </div>

                <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={profileLoading}
                    onClick={() => handleDialogChange(false)}
                    className="cursor-pointer rounded-full px-5 text-sm"
                  >
                    Cancel
                  </Button>

                  <Button
                    type="submit"
                    disabled={profileLoading || !fullName.trim()}
                    className="cursor-pointer rounded-full px-5 text-sm"
                  >
                    {profileLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <UploadCloud className="mr-2 h-4 w-4" />
                        Save changes
                      </>
                    )}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          {/* Footer */}
          <footer className="mt-8 flex flex-col items-center justify-between gap-3 border-t border-border py-5 text-xs text-muted-foreground sm:flex-row">
            <p>© {new Date().getFullYear()} SymptomSync</p>
            <p>Your health, in perspective.</p>
          </footer>
        </div>
      </main>
    </>
  );
}