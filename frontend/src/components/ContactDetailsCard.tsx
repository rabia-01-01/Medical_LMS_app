import React, { useState } from 'react';
import { User, useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';

interface ContactDetailsCardProps {
  targetUser?: User | null;
  canEdit?: boolean;
  onUpdated?: () => void;
}

export function ContactDetailsCard({ targetUser, canEdit, onUpdated }: ContactDetailsCardProps) {
  const { user: currentUser, login } = useAuth();
  const { updateUser, addAuditLog } = useData();

  const user = targetUser || currentUser;
  const isAdmin = currentUser?.role === 'admin';
  const isSelf = Boolean(
    currentUser &&
    user &&
    (currentUser.id === user.id || currentUser.email?.toLowerCase() === user.email?.toLowerCase())
  );
  // Every user can edit their own contact details, and admin can edit any user's contact details
  const showEditButton = Boolean(canEdit || isAdmin || isSelf);

  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({
    email: user?.email || '',
    phone: user?.phone || '',
    whatsapp: (user as any)?.whatsapp || user?.phone || '',
    city: (user as any)?.city || '',
    country: (user as any)?.country || '',
    address: (user as any)?.address || '',
    emergencyContact: (user as any)?.emergencyContact || '',
  });

  const [savedSuccess, setSavedSuccess] = useState(false);

  if (!user) return null;

  const handleOpenEdit = () => {
    setFormData({
      email: user.email || '',
      phone: user.phone || '',
      whatsapp: (user as any).whatsapp || user.phone || '',
      city: (user as any).city || '',
      country: (user as any).country || '',
      address: (user as any).address || '',
      emergencyContact: (user as any).emergencyContact || '',
    });
    setIsEditing(true);
    setSavedSuccess(false);
  };

  const handleSave = () => {
    if (!user) return;
    const actorRole = isAdmin ? 'admin' : (currentUser?.role || 'user');
    const updatedFields = {
      email: formData.email.trim(),
      phone: formData.phone.trim(),
      whatsapp: formData.whatsapp.trim(),
      city: formData.city.trim(),
      country: formData.country.trim(),
      address: formData.address.trim(),
      emergencyContact: formData.emergencyContact.trim(),
    };

    updateUser(
      user.id,
      updatedFields,
      actorRole,
      currentUser?.email
    );

    // Keep active session in sync if editing own profile
    if (isSelf && login && currentUser) {
      login({ ...currentUser, ...updatedFields });
    }

    addAuditLog({
      action: isSelf ? 'Profile Contact Details Updated' : 'Admin User Contact Details Updated',
      userId: currentUser?.id || 'user',
      userName: currentUser?.name || 'User',
      details: `${isSelf ? 'User updated own' : 'Admin updated'} contact info for ${user.name} (${user.role}): Phone=${formData.phone}, Email=${formData.email}, WhatsApp=${formData.whatsapp}`,
    });

    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      setIsEditing(false);
      if (onUpdated) onUpdated();
    }, 1200);
  };

  return (
    <>
      <div className="card space-y-3 border border-gray-200/80 bg-white shadow-2xs">
        <div className="flex items-center justify-between pb-2 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center text-xs">
              <i className="fas fa-address-book" />
            </span>
            <div>
              <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wide">Contact Details</h3>
              <p className="text-[10px] text-gray-400">Verified official communication channels</p>
            </div>
          </div>
          {showEditButton && (
            <button
              type="button"
              onClick={handleOpenEdit}
              className="px-2.5 py-1 bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200/60 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
              title={isAdmin && !isSelf ? "Admin: Edit user contact details" : "Edit your contact details"}
            >
              <i className="fas fa-user-edit text-[10px]" />
              <span>Edit Contact</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {/* Email */}
          <div className="p-2.5 bg-gray-50/80 rounded-xl border border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0 pr-1">
              <span className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center text-[11px] shrink-0">
                <i className="fas fa-envelope" />
              </span>
              <div className="min-w-0">
                <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Email Address</p>
                <p className="font-semibold text-gray-800 text-[11px] truncate">{user.email || '—'}</p>
              </div>
            </div>
            <span className="badge badge-teal text-[8px] py-0 px-1 font-bold shrink-0">Verified</span>
          </div>

          {/* Phone */}
          <div className="p-2.5 bg-gray-50/80 rounded-xl border border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0 pr-1">
              <span className="w-6 h-6 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center text-[11px] shrink-0">
                <i className="fas fa-phone-alt" />
              </span>
              <div className="min-w-0">
                <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Mobile Phone</p>
                <p className="font-semibold text-gray-800 text-[11px] truncate">{user.phone || '—'}</p>
              </div>
            </div>
            {user.phone && (
              <a
                href={`tel:${user.phone}`}
                className="w-6 h-6 rounded-md bg-white border border-gray-200 text-gray-500 hover:text-teal-600 flex items-center justify-center text-[10px] shrink-0 transition"
                title="Call user"
              >
                <i className="fas fa-phone" />
              </a>
            )}
          </div>

          {/* WhatsApp */}
          <div className="p-2.5 bg-gray-50/80 rounded-xl border border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0 pr-1">
              <span className="w-6 h-6 rounded-md bg-emerald-100 text-emerald-700 flex items-center justify-center text-[11px] shrink-0">
                <i className="fab fa-whatsapp" />
              </span>
              <div className="min-w-0">
                <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">WhatsApp Contact</p>
                <p className="font-semibold text-gray-800 text-[11px] truncate">
                  {(user as any).whatsapp || user.phone || '—'}
                </p>
              </div>
            </div>
            {((user as any).whatsapp || user.phone) && (
              <a
                href={`https://wa.me/${String((user as any).whatsapp || user.phone).replace(/[^0-9]/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-[9px] shrink-0 transition flex items-center gap-1 border border-emerald-200"
              >
                <span>Chat</span>
                <i className="fas fa-external-link-alt text-[7px]" />
              </a>
            )}
          </div>

          {/* Address / Location */}
          <div className="p-2.5 bg-gray-50/80 rounded-xl border border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0 pr-1">
              <span className="w-6 h-6 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center text-[11px] shrink-0">
                <i className="fas fa-map-marker-alt" />
              </span>
              <div className="min-w-0">
                <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Address / City</p>
                <p className="font-semibold text-gray-800 text-[11px] truncate">
                  {(user as any).address || (user as any).city ? (
                    `${(user as any).address || ''}${(user as any).city ? `, ${(user as any).city}` : ''}${(user as any).country ? `, ${(user as any).country}` : ''}`
                  ) : (
                    'Rome, Italy'
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Emergency Contact if present */}
        {(user as any).emergencyContact && (
          <div className="p-2 rounded-xl bg-amber-50/70 border border-amber-200 text-[11px] flex items-center justify-between text-amber-900">
            <div className="flex items-center gap-2">
              <i className="fas fa-heartbeat text-amber-600 text-xs" />
              <span><strong>Emergency Contact:</strong> {(user as any).emergencyContact}</span>
            </div>
            <span className="text-[9px] font-bold bg-amber-200/60 text-amber-900 px-1.5 py-0.5 rounded">Guardian</span>
          </div>
        )}

        {!isAdmin && (
          <p className="text-[10px] text-gray-400 italic text-center pt-1">
            <i className="fas fa-shield-alt mr-1 text-teal-600" />
            Contact details verified. Administrators have permission to edit and update your contact records.
          </p>
        )}
      </div>

      {/* Admin Edit Contact Details Modal */}
      {isEditing && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-sm p-5 shadow-2xl animate-slide-up space-y-3.5">
            <div className="flex items-center justify-between pb-2 border-b border-gray-100">
              <div>
                <h3 className="text-sm font-extrabold text-gray-900">Edit Contact Details</h3>
                <p className="text-[11px] text-teal-700 font-semibold">{user.name} ({user.role})</p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 flex items-center justify-center text-xs transition"
              >
                <i className="fas fa-times" />
              </button>
            </div>

            {savedSuccess && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-bold flex items-center gap-1.5 animate-fade-in">
                <i className="fas fa-check-circle text-emerald-600" />
                <span>Contact details updated successfully!</span>
              </div>
            )}

            <div className="space-y-2.5">
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Mobile Phone Number *</label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-gray-400 text-xs">
                    <i className="fas fa-phone" />
                  </span>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData(p => ({ ...p, phone: e.target.value }))}
                    placeholder="+1 555-0100 / +91 98765 43210"
                    className="w-full pl-8 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-teal-500 font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Email Address *</label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-gray-400 text-xs">
                    <i className="fas fa-envelope" />
                  </span>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData(p => ({ ...p, email: e.target.value }))}
                    placeholder="student@medical.lms"
                    className="w-full pl-8 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-teal-500 font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">WhatsApp / Alternate Number</label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-emerald-600 text-xs">
                    <i className="fab fa-whatsapp" />
                  </span>
                  <input
                    type="text"
                    value={formData.whatsapp}
                    onChange={(e) => setFormData(p => ({ ...p, whatsapp: e.target.value }))}
                    placeholder="+39 340 123 4567"
                    className="w-full pl-8 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-teal-500 font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">City</label>
                  <input
                    type="text"
                    value={formData.city}
                    onChange={(e) => setFormData(p => ({ ...p, city: e.target.value }))}
                    placeholder="Rome, Milan, Delhi"
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Country</label>
                  <input
                    type="text"
                    value={formData.country}
                    onChange={(e) => setFormData(p => ({ ...p, country: e.target.value }))}
                    placeholder="Italy, India"
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Residential Address</label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData(p => ({ ...p, address: e.target.value }))}
                  placeholder="Street name, Building, Landmark"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Emergency / Guardian Contact</label>
                <input
                  type="text"
                  value={formData.emergencyContact}
                  onChange={(e) => setFormData(p => ({ ...p, emergencyContact: e.target.value }))}
                  placeholder="+1 555-0199 (Guardian / Parent)"
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="btn-secondary flex-1 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="flex-1 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold text-xs transition shadow-xs flex items-center justify-center gap-1.5"
              >
                <i className="fas fa-save text-[11px]" />
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
