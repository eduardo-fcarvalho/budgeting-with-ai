import { useState, type FormEvent } from "react";
import { message } from "./api";
import { CategoryDot } from "./Breakdown";
import { Icon } from "./Icon";
import type { useDiary } from "./useDiary";

export function CategorySettings({ diary }: { diary: ReturnType<typeof useDiary> }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const categories = diary.data?.categories ?? [];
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
    setPending(true);
    try {
      await diary.createCategory(trimmed);
      setName("");
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  async function removeCategory(category: string) {
    if (disabled) return;
    setError("");
    setPending(true);
    try {
      await diary.deleteCategory(category);
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="settings-categories" aria-labelledby="categories-title">
      <div>
        <h2 id="categories-title">Categorias pessoais</h2>
        <p>Organize seus gastos com as categorias cadastradas aqui.</p>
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
      {categories.length > 0 ? (
        <ul className="category-list" aria-label="Categorias pessoais cadastradas">
          {categories.map((category) => (
            <li key={category} className="category-item">
              <span className="category-item-name">
                <CategoryDot category={category} />
                <span>{category}</span>
              </span>
              <button
                type="button"
                className="text category-delete"
                aria-label={`Excluir categoria ${category}`}
                disabled={disabled}
                onClick={() => void removeCategory(category)}
              >
                <Icon name="trash" size={18} />
              </button>
            </li>
          ))}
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
