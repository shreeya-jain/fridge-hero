const API_KEY_STORAGE = "fridge-hero-api-key";
const GEMINI_MODEL = "gemini-2.5-flash";
const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

const recipeForm = document.getElementById("recipe-form");
const ingredientInputs = [
  document.getElementById("ingredient-1"),
  document.getElementById("ingredient-2"),
  document.getElementById("ingredient-3"),
];
const resultCard = document.getElementById("result-card");
const resultLoading = document.getElementById("result-loading");
const resultContent = document.getElementById("result-content");
const apiKeyInput = document.getElementById("api-key");
const cookBtn = recipeForm.querySelector(".btn-cook");

apiKeyInput.value = localStorage.getItem(API_KEY_STORAGE) || "";
apiKeyInput.addEventListener("input", () => {
  localStorage.setItem(API_KEY_STORAGE, apiKeyInput.value.trim());
});

ingredientInputs.forEach((input) => {
  input.addEventListener("input", () => input.classList.remove("input-error"));
});

recipeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  fetchRecipe();
});

function getIngredients() {
  return ingredientInputs.map((input) => input.value.trim());
}

function validateIngredients(ingredients) {
  clearFieldErrors();

  const emptyIndexes = ingredients
    .map((value, index) => (value ? -1 : index))
    .filter((index) => index !== -1);

  if (emptyIndexes.length > 0) {
    emptyIndexes.forEach((index) => {
      ingredientInputs[index].classList.add("input-error");
    });
    return {
      valid: false,
      message: "Please fill in all three ingredients before cooking magic.",
    };
  }

  return { valid: true };
}

function clearFieldErrors() {
  ingredientInputs.forEach((input) => input.classList.remove("input-error"));
}

function buildPrompt(ingredient1, ingredient2, ingredient3) {
  return `You are a creative chef. Given these 3 ingredients: ${ingredient1}, ${ingredient2}, ${ingredient3}, create:
1. A fancy French-inspired dish name
2. A 3-step cooking instruction (each step one sentence)
Format as JSON: {dishName: string, steps: string[]}`;
}

function parseRecipeJson(rawText) {
  const trimmed = rawText.trim();

  try {
    return JSON.parse(trimmed);
  } catch {
    const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("Could not parse recipe from the API response.");
    }
    return JSON.parse(jsonMatch[0]);
  }
}

function validateRecipeData(data) {
  if (!data || typeof data !== "object") {
    throw new Error("Invalid recipe format received.");
  }
  if (!data.dishName || typeof data.dishName !== "string") {
    throw new Error("Recipe is missing a dish name.");
  }
  if (!Array.isArray(data.steps) || data.steps.length === 0) {
    throw new Error("Recipe is missing cooking steps.");
  }
  return {
    dishName: data.dishName.trim(),
    steps: data.steps.map((step) => String(step).trim()).filter(Boolean),
  };
}

function revealResultCard() {
  resultCard.hidden = true;
  resultCard.classList.remove("result-card--animate");
  void resultCard.offsetWidth;
  resultCard.hidden = false;
  resultCard.classList.add("result-card--animate");
}

function renderRecipe({ dishName, steps }) {
  resultContent.innerHTML = "";
  resultContent.classList.remove("error");

  const title = document.createElement("h3");
  title.className = "dish-name";
  title.textContent = dishName;

  const list = document.createElement("ol");
  list.className = "dish-steps";
  steps.forEach((step) => {
    const item = document.createElement("li");
    item.textContent = step;
    list.appendChild(item);
  });

  resultContent.append(title, list);
  resultContent.hidden = false;
}

function showError(message) {
  revealResultCard();
  resultLoading.hidden = true;
  resultContent.hidden = false;
  resultContent.classList.add("error");
  resultContent.textContent = message;
}

async function fetchRecipe() {
  const [ingredient1, ingredient2, ingredient3] = getIngredients();
  const validation = validateIngredients([ingredient1, ingredient2, ingredient3]);

  if (!validation.valid) {
    showError(validation.message);
    return;
  }

  const apiKey = apiKeyInput.value.trim();
  if (!apiKey) {
    showError("Add your Gemini API key in settings first.");
    return;
  }

  revealResultCard();
  resultLoading.hidden = false;
  resultContent.hidden = true;
  resultContent.classList.remove("error");
  cookBtn.disabled = true;

  const prompt = buildPrompt(ingredient1, ingredient2, ingredient3);

  try {
    const response = await fetch(
      `${API_BASE}/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                dishName: { type: "STRING" },
                steps: {
                  type: "ARRAY",
                  items: { type: "STRING" },
                },
              },
              required: ["dishName", "steps"],
            },
          },
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      const message = data?.error?.message || `Request failed (${response.status})`;
      throw new Error(message);
    }

    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new Error("No recipe returned. Try again.");
    }

    const parsed = validateRecipeData(parseRecipeJson(rawText));
    renderRecipe(parsed);
  } catch (err) {
    if (err instanceof SyntaxError) {
      showError("The chef returned invalid JSON. Please try again.");
    } else {
      showError(err.message || "Something went wrong. Please try again.");
    }
  } finally {
    resultLoading.hidden = true;
    cookBtn.disabled = false;
  }
}
