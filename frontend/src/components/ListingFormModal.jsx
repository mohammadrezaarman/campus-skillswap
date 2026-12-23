import React, { useEffect, useState } from 'react';
import { buildCategoryOptions } from '../utils/format';
import Modal from './Modal';

export default function ListingFormModal({
  open,
  onClose,
  onSubmit,
  categories = [],
  initialListing = null,
}) {
  const isEdit = Boolean(initialListing);
  const categoryOptions = buildCategoryOptions(categories);

  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [level, setLevel] = useState('beginner');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [totalHours, setTotalHours] = useState('6.00');
  const [offeredCount, setOfferedCount] = useState(6);
  const [teachingMode, setTeachingMode] = useState('online');
  const [platform, setPlatform] = useState('');
  const [commPref, setCommPref] = useState('');
  const [availabilityNotes, setAvailabilityNotes] = useState('');
  const [listingStatus, setListingStatus] = useState('active');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initialListing) {
      setCategoryId(String(initialListing.category_id));
      setTitle(initialListing.title || '');
      setDescription(initialListing.description || '');
      setLevel(initialListing.level || 'beginner');
      setDurationMinutes(initialListing.session_duration_minutes ?? 60);
      setTotalHours(String(initialListing.total_teaching_hours ?? '6.00'));
      setOfferedCount(initialListing.offered_session_count ?? 6);
      setTeachingMode(initialListing.teaching_mode || 'online');
      setPlatform(initialListing.platform || '');
      setCommPref(initialListing.communication_preference || '');
      setAvailabilityNotes(initialListing.availability_notes || '');
      setListingStatus(initialListing.listing_status || 'active');
    } else {
      setCategoryId(categoryOptions[0] ? String(categoryOptions[0].category_id) : '');
      setTitle('');
      setDescription('');
      setLevel('beginner');
      setDurationMinutes(60);
      setTotalHours('6.00');
      setOfferedCount(6);
      setTeachingMode('online');
      setPlatform('Google Meet');
      setCommPref('University email');
      setAvailabilityNotes('');
      setListingStatus('active');
    }
  }, [open, initialListing, categories.length]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const payload = {
      category_id: Number(categoryId),
      title: title.trim(),
      description: description.trim(),
      level,
      session_duration_minutes: Number(durationMinutes),
      total_teaching_hours: String(totalHours).trim(),
      offered_session_count: Number(offeredCount),
      teaching_mode: teachingMode,
      platform: platform.trim() || null,
      communication_preference: commPref.trim() || null,
      availability_notes: availabilityNotes.trim() || null,
    };
    if (!isEdit) {
      payload.listing_status = listingStatus;
    }

    setSubmitting(true);
    try {
      await onSubmit(payload);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save listing');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title={isEdit ? `Edit listing #${initialListing.listing_id}` : 'Create teaching listing'} onClose={onClose} wide>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label" htmlFor="listing-form-category">Skill Category *</label>
            <select
              id="listing-form-category"
              className="form-control"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              required
            >
              {categoryOptions.map((cat) => (
                <option key={cat.category_id} value={cat.category_id}>
                  {cat.fullPath}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="listing-form-level">Difficulty Level *</label>
            <select
              id="listing-form-level"
              className="form-control"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              required
            >
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="listing-form-title">Listing Title *</label>
          <input
            id="listing-form-title"
            type="text"
            className="form-control"
            maxLength={200}
            placeholder="e.g., Practical PostgreSQL Indexing & Query Tuning"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="listing-form-description">Description *</label>
          <textarea
            id="listing-form-description"
            className="form-control"
            placeholder="Describe topics covered, prerequisites, and expected outcomes..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
        </div>

        <div className="grid-3">
          <div className="form-group">
            <label className="form-label" htmlFor="listing-form-duration">Session Duration (min ≥ 30) *</label>
            <input
              id="listing-form-duration"
              type="number"
              min={30}
              step={5}
              className="form-control"
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="listing-form-total-hours">Total Teaching Hours *</label>
            <input
              id="listing-form-total-hours"
              type="text"
              pattern="^\d{1,6}(\.\d{1,2})?$"
              title="Positive number with up to 2 decimal places (e.g., 6 or 7.50)"
              className="form-control"
              value={totalHours}
              onChange={(e) => setTotalHours(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="listing-form-session-count">Offered Session Count *</label>
            <input
              id="listing-form-session-count"
              type="number"
              min={1}
              step={1}
              className="form-control"
              value={offeredCount}
              onChange={(e) => setOfferedCount(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="grid-2">
          <div className="form-group">
            <label className="form-label" htmlFor="listing-form-mode">Teaching Mode *</label>
            <select
              id="listing-form-mode"
              className="form-control"
              value={teachingMode}
              onChange={(e) => setTeachingMode(e.target.value)}
              required
            >
              <option value="online">Online</option>
              <option value="in_person">In Person</option>
              <option value="hybrid">Hybrid</option>
            </select>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="listing-form-platform">Platform / Location</label>
            <input
              id="listing-form-platform"
              type="text"
              maxLength={100}
              className="form-control"
              placeholder="Google Meet, Zoom, DEU Library..."
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
            />
          </div>
        </div>

        <div className="grid-2">
          <div className="form-group">
            <label className="form-label" htmlFor="listing-form-communication">Communication Preference</label>
            <input
              id="listing-form-communication"
              type="text"
              maxLength={100}
              className="form-control"
              placeholder="University email, platform messages..."
              value={commPref}
              onChange={(e) => setCommPref(e.target.value)}
            />
          </div>

          {!isEdit && (
            <div className="form-group">
              <label className="form-label" htmlFor="listing-form-visibility">Initial Visibility *</label>
              <select
                id="listing-form-visibility"
                className="form-control"
                value={listingStatus}
                onChange={(e) => setListingStatus(e.target.value)}
              >
                <option value="active">Active (Publish Now)</option>
                <option value="draft">Draft (Private)</option>
              </select>
            </div>
          )}
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="listing-form-availability">Availability Notes</label>
          <input
            id="listing-form-availability"
            type="text"
            className="form-control"
            placeholder="e.g., Weekday evenings after 18:00 or Friday afternoons"
            value={availabilityNotes}
            onChange={(e) => setAvailabilityNotes(e.target.value)}
          />
        </div>

        <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: '1rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Listing'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
