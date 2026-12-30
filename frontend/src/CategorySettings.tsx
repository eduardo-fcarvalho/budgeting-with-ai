import { useId, useRef, useState, type FormEvent } from "react";
import { message } from "./api";
import {
  CATEGORY_ICON_GROUPS,
  CategoryIcon,
  categoryIconLabel,
  resolveCategoryIcon,
  type CategoryIconId,
} from "./categoryIcons";
import { categoryTone } from "./domain";
import { Icon } from "./Icon";
import type { useDiary } from "./useDiary";

export function CategorySettings({ diary }: { diary: ReturnType<typeof useDiary> }) {
  const pickerPrefix = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{ category: string; text: string } | null>(null);
  const iconTriggers = useRef(new Map<string, HTMLButtonElement>());
  const deleteTriggers = useRef(new Map<string, HTMLButtonElement>());

  const categories = diary.data?.categories ?? [];
  const categoryIcons = diary.data?.categoryIcons;
  const disabled = !diary.online || diary.busy || pending;

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Informe o nome da categoria pessoal.");
      return;
    }
    setError("");
    setDeleteError(null);
    setConfirmingDelete(null);
    setStatus("");
    setPending(true);
    try {
      const created = await diary.createCategory(trimmed);
      setName("");
      setStatus(
        `Categoria "${created.name}" adicionada com ícone ${categoryIconLabel(created.icon)}.`,
      );
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  async function chooseIcon(category: string, icon: CategoryIconId) {
    if (disabled) return;
    setError("");
    setDeleteError(null);
    setConfirmingDelete(null);
    setStatus("");
    setPending(true);
    try {
      await diary.updateCategoryIcon(category, icon);
      setEditingCategory(null);
      setStatus(`Ícone de "${category}" alterado para ${categoryIconLabel(icon)}.`);
      iconTriggers.current.get(category)?.focus();
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  function closePicker(category: string) {
    setEditingCategory(null);
    iconTriggers.current.get(category)?.focus();
  }

  async function removeCategory(category: string) {
    if (disabled) return;
    setError("");
    setDeleteError(null);
    setStatus("");
    setPending(true);
    try {
      if (editingCategory === category) setEditingCategory(null);
      await diary.deleteCategory(category);
      setConfirmingDelete(null);
      setStatus(`Categoria "${category}" excluída.`);
    } catch (err) {
      setConfirmingDelete(null);
      setDeleteError({ category, text: message(err) });
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="settings-categories" aria-labelledby="categories-title">
      <div>
        <h2 id="categories-title">Categorias pessoais</h2>
        <p>Organize seus gastos e toque no ícone para personalizá-lo.</p>
      </div>
      <form className="categories-form" onSubmit={addCategory} noValidate>
        <label htmlFor="new-category-name">Nova categoria</label>
        <div className="categories-input-row">
          <input
            id="new-category-name"
            type="text"
            value={name}
            maxLength={80}
            disabled={disabled}
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" className="primary" disabled={disabled}>
            Adicionar categoria
          </button>
        </div>
      </form>
      {error && (
        <p className="categories-error" role="alert">
          {error}
        </p>
      )}
      <p className="categories-status" role="status">
        {status}
      </p>
      {categories.length > 0 ? (
        <ul className="category-list" aria-label="Categorias pessoais cadastradas">
          {categories.map((category, index) => {
            const currentIcon = resolveCategoryIcon(category, categoryIcons);
            const isOpen = editingCategory === category && !disabled;
            const pickerId = `${pickerPrefix}-picker-${index}`;
            return (
              <li key={category} className="category-item">
                <div className="category-item-row">
                  <button
                    type="button"
                    className="category-icon-trigger"
                    data-tone={String(categoryTone(category))}
                    aria-label={`Alterar ícone da categoria ${category}`}
                    aria-expanded={isOpen}
                    aria-controls={isOpen ? pickerId : undefined}
                    disabled={disabled}
                    ref={(button) => {
                      if (button) iconTriggers.current.set(category, button);
                      else iconTriggers.current.delete(category);
                    }}
                    onClick={() => setEditingCategory(isOpen ? null : category)}
                  >
                    <CategoryIcon icon={currentIcon} size={20} />
                  </button>
                  <span className="category-item-name">{category}</span>
                  <button
                    type="button"
                    className="text category-delete"
                    aria-label={`Excluir categoria ${category}`}
                    disabled={disabled}
                    ref={(button) => {
                      if (button) deleteTriggers.current.set(category, button);
                      else deleteTriggers.current.delete(category);
                    }}
                    onClick={() => {
                      setError("");
                      setDeleteError(null);
                      setStatus("");
                      if (editingCategory === category) setEditingCategory(null);
                      setConfirmingDelete(category);
                    }}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </div>
                {confirmingDelete === category && (
                  <div className="category-delete-confirm">
                    <span>{`Excluir "${category}"?`}</span>
                    <div className="category-delete-confirm-actions">
                      <button
                        type="button"
                        className="danger"
                        disabled={disabled}
                        onClick={() => void removeCategory(category)}
                      >
                        Sim, excluir
                      </button>
                      <button
                        type="button"
                        className="text"
                        autoFocus
                        disabled={disabled}
                        onClick={() => {
                          setConfirmingDelete(null);
                          deleteTriggers.current.get(category)?.focus();
                        }}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
                {deleteError?.category === category && (
                  <p className="category-item-error" role="alert">
                    {deleteError.text}
                  </p>
                )}
                {isOpen && (
                  <div
                    id={pickerId}
                    className="category-icon-picker"
                    role="group"
                    aria-label={`Escolher ícone para ${category}`}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        closePicker(category);
                      }
                    }}
                  >
                    <div className="category-icon-picker-header">
                      <span className="category-icon-picker-current">
                        {`Ícone: ${categoryIconLabel(currentIcon)}`}
                      </span>
                      <button
                        type="button"
                        className="text category-icon-picker-close"
                        onClick={() => closePicker(category)}
                      >
                        Fechar
                      </button>
                    </div>
                    {CATEGORY_ICON_GROUPS.map((group) => (
                      <div key={group.label} className="category-icon-group">
                        <span className="category-icon-group-label">{group.label}</span>
                        <div className="category-icon-grid">
                          {group.icons.map((iconId) => (
                            <button
                              key={iconId}
                              type="button"
                              className="category-icon-option"
                              aria-label={categoryIconLabel(iconId)}
                              aria-pressed={currentIcon === iconId}
                              title={categoryIconLabel(iconId)}
                              disabled={disabled}
                              onClick={() => void chooseIcon(category, iconId)}
                            >
                              <CategoryIcon icon={iconId} size={20} />
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="categories-empty">
          {diary.data
            ? "Nenhuma categoria pessoal cadastrada."
            : "Aguardando categorias."}
        </p>
      )}
    </section>
  );
}
