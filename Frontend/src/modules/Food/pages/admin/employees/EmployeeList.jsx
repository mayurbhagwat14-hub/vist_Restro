import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { KeyRound, Plus, Search, Shield, Trash2, ToggleLeft, ToggleRight } from "lucide-react";
import { toast } from "sonner";
import { adminAPI } from "@food/api";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@food/components/ui/dialog";


const ADMIN_FALLBACK_IMAGE = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='3' width='18' height='18' rx='2' ry='2'/%3E%3Ccircle cx='8.5' cy='8.5' r='1.5'/%3E%3Cpolyline points='21 15 16 10 5 21'/%3E%3C/svg%3E";
const SUBADMIN_EMAIL_REGEX = /^(?!.*\.\.)([A-Za-z0-9]+[._%+-]?)*[A-Za-z0-9]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}$/;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
const NAME_REGEX = /^[A-Za-z]+(?:\s+[A-Za-z]+)*$/;

const hasSuspiciousEmailTld = (emailValue) => {
  const email = String(emailValue || "").trim().toLowerCase();
  const domain = email.split("@")[1] || "";
  const tld = domain.split(".").pop() || "";
  if (!tld) return true;
  if (/^com+$/i.test(tld) && tld !== "com") return true;
  if (/(.)\1{2,}/.test(tld)) return true;
  return false;
};

const getPasswordError = (password) => {
  if (!password) return "Password is required.";
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password) || !/[^\w\s]/.test(password)) {
    return "Use uppercase, lowercase, number, and special character.";
  }
  return "";
};

const errorMessage = (err, fallback) => err?.response?.data?.message || fallback;

export default function EmployeeList() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [passwordTarget, setPasswordTarget] = useState(null);
  const [newPassword, setNewPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const validateForm = (payload) => {
    const nextErrors = {};
    const name = String(payload?.name || "").trim();
    const email = String(payload?.email || "").trim().toLowerCase();
    const phone = String(payload?.phone || "").trim();
    const password = String(payload?.password || "");

    if (!name) {
      nextErrors.name = "Name is required.";
    } else if (name.length < 2) {
      nextErrors.name = "Name must be at least 2 characters.";
    } else if (!NAME_REGEX.test(name)) {
      nextErrors.name = "Name can contain only letters and spaces.";
    }

    if (!email) {
      nextErrors.email = "Email is required.";
    } else if (!SUBADMIN_EMAIL_REGEX.test(email) || hasSuspiciousEmailTld(email)) {
      nextErrors.email = "Enter a valid email address.";
    }

    if (!phone) {
      nextErrors.phone = "Phone is required.";
    } else if (!INDIAN_MOBILE_REGEX.test(phone)) {
      nextErrors.phone = "Enter a valid 10-digit Indian mobile number.";
    }

    const passwordIssue = getPasswordError(password);
    if (passwordIssue) nextErrors.password = passwordIssue;

    return nextErrors;
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await adminAPI.getSubAdmins({ search });
      setItems(Array.isArray(res?.data?.data?.items) ? res.data.data.items : []);
    } catch (err) {
      setItems([]);
      toast.error(errorMessage(err, "Failed to load sub admins"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    if (!search.trim()) return items;
    const q = search.toLowerCase();
    return items.filter((it) => [it.name, it.email, it.phone].some((v) => String(v || "").toLowerCase().includes(q)));
  }, [items, search]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const normalizedForm = {
      name: String(form.name || "").trim(),
      email: String(form.email || "").trim().toLowerCase(),
      phone: String(form.phone || "").trim(),
      password: String(form.password || ""),
    };
    const validationErrors = validateForm(normalizedForm);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setSaving(true);
    try {
      await adminAPI.createSubAdmin(normalizedForm);
      setForm({ name: "", email: "", phone: "", password: "" });
      setErrors({});
      toast.success("Sub admin created with order access.");
      await load();
    } catch (err) {
      toast.error(errorMessage(err, "Failed to create sub admin"));
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (item) => {
    try {
      await adminAPI.updateSubAdminStatus(item._id, !item.isActive);
      toast.success(item.isActive ? "Sub admin disabled" : "Sub admin enabled");
      await load();
    } catch (err) {
      toast.error(errorMessage(err, "Failed to update status"));
    }
  };

  const remove = async (item) => {
    if (!window.confirm(`Delete ${item.name || item.email}?`)) return;
    try {
      await adminAPI.deleteSubAdmin(item._id);
      toast.success("Sub admin deleted");
      await load();
    } catch (err) {
      toast.error(errorMessage(err, "Failed to delete sub admin"));
    }
  };

  const openPasswordDialog = (item) => {
    setNewPassword("");
    setPasswordError("");
    setPasswordTarget(item);
  };

  const savePassword = async (e) => {
    e.preventDefault();
    const issue = getPasswordError(newPassword);
    setPasswordError(issue);
    if (issue) return;
    setSavingPassword(true);
    try {
      await adminAPI.resetSubAdminPassword(passwordTarget._id, newPassword);
      toast.success("Password updated");
      setPasswordTarget(null);
    } catch (err) {
      toast.error(errorMessage(err, "Failed to update password"));
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="p-4 lg:p-6 bg-slate-50 min-h-screen space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h1 className="text-2xl font-bold text-slate-900">Sub Admin Management</h1>
        <p className="text-sm text-slate-600 mt-1">Sub admins can only manage orders. New ones can view and edit orders; use Permissions to change that.</p>
      </div>

      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <input
            className={`border rounded-lg px-3 py-2 w-full ${errors.name ? "border-red-400" : ""}`}
            placeholder="Name"
            value={form.name}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/[^A-Za-z\s]/g, "").replace(/\s{2,}/g, " ");
              setForm((p) => ({ ...p, name: cleaned }));
              if (errors.name) setErrors((prev) => ({ ...prev, name: "" }));
            }}
          />
          {errors.name ? <p className="mt-1 text-xs text-red-600">{errors.name}</p> : null}
        </div>
        <div>
          <input
            className={`border rounded-lg px-3 py-2 w-full ${errors.email ? "border-red-400" : ""}`}
            placeholder="Email"
            value={form.email}
            onChange={(e) => {
              setForm((p) => ({ ...p, email: e.target.value }));
              if (errors.email) setErrors((prev) => ({ ...prev, email: "" }));
            }}
          />
          {errors.email ? <p className="mt-1 text-xs text-red-600">{errors.email}</p> : null}
        </div>
        <div>
          <input
            className={`border rounded-lg px-3 py-2 w-full ${errors.phone ? "border-red-400" : ""}`}
            placeholder="Phone"
            value={form.phone}
            onChange={(e) => {
              const onlyDigits = e.target.value.replace(/\D/g, "").slice(0, 10);
              setForm((p) => ({ ...p, phone: onlyDigits }));
              if (errors.phone) setErrors((prev) => ({ ...prev, phone: "" }));
            }}
          />
          {errors.phone ? <p className="mt-1 text-xs text-red-600">{errors.phone}</p> : null}
        </div>
        <div>
          <input
            className={`border rounded-lg px-3 py-2 w-full ${errors.password ? "border-red-400" : ""}`}
            placeholder="Password"
            type="password"
            value={form.password}
            onChange={(e) => {
              setForm((p) => ({ ...p, password: e.target.value }));
              if (errors.password) setErrors((prev) => ({ ...prev, password: "" }));
            }}
          />
          {errors.password ? <p className="mt-1 text-xs text-red-600">{errors.password}</p> : null}
        </div>
        <div className="md:col-span-2">
          <button disabled={saving} className="inline-flex items-center gap-2 px-4 py-2 bg-black text-white rounded-lg">
            <Plus className="w-4 h-4" /> Create Sub Admin
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="relative w-full max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="border rounded-lg pl-9 pr-3 py-2 w-full" placeholder="Search sub admins" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <button className="px-3 py-2 border rounded-lg text-sm" onClick={load}>Refresh</button>
        </div>

        {loading ? <div className="text-sm text-slate-500">Loading...</div> : (
          <div className="space-y-3">
            {filtered.map((item) => (
              <div key={item._id} className="border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">{item.name || "Unnamed"}</p>
                  <p className="text-sm text-slate-600">{item.email} {item.phone ? `• ${item.phone}` : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Link to={`/admin/food/employee-role?id=${item._id}`} className="inline-flex items-center gap-1 px-3 py-2 border rounded-lg text-sm">
                    <Shield className="w-4 h-4" /> Permissions
                  </Link>
                  <button onClick={() => openPasswordDialog(item)} className="px-3 py-2 border rounded-lg text-sm inline-flex items-center gap-1">
                    <KeyRound className="w-4 h-4" /> Password
                  </button>
                  <button onClick={() => toggleStatus(item)} className="px-3 py-2 border rounded-lg text-sm inline-flex items-center gap-1">
                    {item.isActive ? <ToggleRight className="w-4 h-4 text-green-600" /> : <ToggleLeft className="w-4 h-4 text-slate-500" />}
                    {item.isActive ? "Disable" : "Enable"}
                  </button>
                  <button onClick={() => remove(item)} className="px-3 py-2 border border-red-200 text-red-600 rounded-lg text-sm inline-flex items-center gap-1">
                    <Trash2 className="w-4 h-4" /> Delete
                  </button>
                </div>
              </div>
            ))}
            {!filtered.length && <div className="text-sm text-slate-500">No sub admins found.</div>}
          </div>
        )}
      </div>

      <Dialog open={Boolean(passwordTarget)} onOpenChange={(open) => !open && !savingPassword && setPasswordTarget(null)}>
        <DialogContent className="p-6">
          <DialogHeader>
            <DialogTitle>Set new password</DialogTitle>
            <DialogDescription>{passwordTarget?.email} will need to log in again.</DialogDescription>
          </DialogHeader>
          <form onSubmit={savePassword} className="space-y-3">
            <input
              type="password"
              autoComplete="new-password"
              aria-label="New password"
              placeholder="New password"
              className="border rounded-lg px-3 py-2 w-full"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            {passwordError ? <p className="text-xs text-red-600">{passwordError}</p> : null}
            <button disabled={savingPassword} className="px-4 py-2 bg-black text-white rounded-lg">
              {savingPassword ? "Saving..." : "Save Password"}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
