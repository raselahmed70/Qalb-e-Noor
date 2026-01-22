// Islamic AI Chat Logic - Advanced Version
// Supports Nested Models, Accordions, and Multi-Model Comparison

// Initialize Supabase (Use same credentials as Salah Tracker)
const supabaseUrl = 'https://hrrlgrnrvsjlekolwuoi.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhycmxncm5ydnNqbGVrb2x3dW9pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjkwOTAwOTYsImV4cCI6MjA4NDY2NjA5Nn0.XY8aSp1PqeGDuy8yT3r6WFt1D2pcq03nfe2374zotF4';
const chatSb = supabase.createClient(supabaseUrl, supabaseKey);

const API_URL = "https://openrouter.ai/api/v1/chat/completions";
let DYNAMIC_API_KEY = null;

// Fetch API Key from DB
async function getApiKey() {
    if (DYNAMIC_API_KEY) return DYNAMIC_API_KEY;

    const { data, error } = await chatSb
        .from('admin_settings')
        .select('value')
        .eq('key', 'openrouter_api_key')
        .single();

    if (data && data.value) {
        DYNAMIC_API_KEY = data.value;
        return DYNAMIC_API_KEY;
    } else {
        console.error("Failed to fetch API Key from DB");
        return null;
    }
}

// Expanded Personas Dictionary with strict role definitions
const PERSONAS = {
    // Al-Quran
    quran_general: { name: "Quranic Guide", role: "Quran Scholar", desc: "Interpret using Verses and general Tafsir." },
    quran_tafsir: { name: "Tafsir Ibn Kathir", role: "Tafsir Expert", desc: "Interpret verses strictly according to Ibn Kathir's methodology." },

    // Al-Hadith
    hadith_bukhari: { name: "Sahih Al-Bukhari", role: "Sahih Bukhari Expert", desc: "Answer specific queries ONLY using Hadith found in Sahih Bukhari. You MUST mention the Hadith number." },
    hadith_muslim: { name: "Sahih Muslim", role: "Sahih Muslim Expert", desc: "Answer specific queries ONLY using Hadith found in Sahih Muslim." },
    hadith_tirmidhi: { name: "Jami At-Tirmidhi", role: "Tirmidhi Expert", desc: "Answer using narrations strictly from Jami At-Tirmidhi." },
    hadith_abu_dawood: { name: "Sunan Abu Dawood", role: "Abu Dawood Expert", desc: "Answer using narrations strictly from Sunan Abu Dawood." },

    // Fiqh
    fiqh_hanafi: { name: "Hanafi Fiqh", role: "Hanafi Mufti", desc: "Answer questions according to the rulings of Imam Abu Hanifa and the Hanafi Madhhab." },
    fiqh_shafi: { name: "Shafi Fiqh", role: "Shafi Mufti", desc: "Answer questions according to the rulings of Imam Al-Shafi'i and the Shafi Madhhab." },
    fiqh_maliki: { name: "Maliki Fiqh", role: "Maliki Mufti", desc: "Answer questions according to the rulings of Imam Malik and the Maliki Madhhab." },
    fiqh_hanbali: { name: "Hanbali Fiqh", role: "Hanbali Mufti", desc: "Answer questions according to the rulings of Imam Ahmad ibn Hanbal and the Hanbali Madhhab." },

    // Specialized
    history: { name: "Islamic History", role: "Islamic Historian", desc: "Narrate events from the Seerah and Caliphates with historical accuracy." },
    finance: { name: "Islamic Finance", role: "Islamic Finance Expert", desc: "Explain Halal/Haram investment, Zakat, and Riba rulings." },
    mental: { name: "Mental Health", role: "Islamic Counselor", desc: "Combine psychology with Quranic spiritual guidance (Tawakkul, Sabr)." },
    parenting: { name: "Parenting Coach", role: "Parenting Coach", desc: "Advise on raising children with Islamic values and Sunnah." },
    comparative: { name: "Comparative Religion", role: "Comparative Religion Scholar", desc: "Discuss other faiths respectfully from an Islamic perspective." }
};

// State
let currentModel = 'quran_general';
let isCompareMode = false;
let chatHistory = []; // Only for single mode context
let selectedCompareModels = new Set();

document.addEventListener('DOMContentLoaded', () => {
    // Elements
    const sidebar = document.getElementById('chatSidebar');
    const modelItems = document.querySelectorAll('.model-item');
    const compareToggle = document.getElementById('compareModeToggle');
    const categoryHeaders = document.querySelectorAll('.category-header');

    const sendBtn = document.getElementById('sendBtn');
    const messageInput = document.getElementById('messageInput');
    const chatContainer = document.getElementById('chatMessages');
    const modelNameHeader = document.getElementById('currentModelName');

    // 1. Accordion Logic
    categoryHeaders.forEach(header => {
        header.addEventListener('click', () => {
            const items = header.nextElementSibling;
            // Toggle visibility (simple version)
            // Ideally animate max-height, but for now toggle display
            if (items.style.display === 'none') {
                items.style.display = 'flex';
                header.querySelector('i.fa-chevron-down').style.transform = 'rotate(0deg)';
            } else {
                items.style.display = 'none';
                header.querySelector('i.fa-chevron-down').style.transform = 'rotate(-90deg)';
            }
        });
    });

    // 2. Compare Mode Toggle
    compareToggle.addEventListener('change', (e) => {
        isCompareMode = e.target.checked;
        if (isCompareMode) {
            sidebar.classList.add('compare-mode');
            modelNameHeader.innerText = "Multi-Model Comparison";
            chatContainer.innerHTML = '';
            addMessage("Comparison Mode Enabled. Select multiple models and ask a question.", 'ai');
        } else {
            sidebar.classList.remove('compare-mode');
            modelNameHeader.innerText = PERSONAS[currentModel].name;
            chatContainer.innerHTML = '';
            addMessage(`Switched to Single Mode (${PERSONAS[currentModel].name}).`, 'ai');
            selectedCompareModels.clear();
            document.querySelectorAll('.compare-checkbox').forEach(cb => cb.checked = false);
        }
    });

    // 3. Model Selection Logic
    modelItems.forEach(item => {
        // Handle Sidebar Item Click
        item.addEventListener('click', (e) => {
            const modelKey = item.getAttribute('data-model');
            const checkbox = item.querySelector('.compare-checkbox');

            if (isCompareMode) {
                // Toggle Checkbox
                // Prevent double toggle if clicking the checkbox directly vs the div
                if (e.target !== checkbox) {
                    checkbox.checked = !checkbox.checked;
                }

                if (checkbox.checked) {
                    selectedCompareModels.add(modelKey);
                } else {
                    selectedCompareModels.delete(modelKey);
                }
            } else {
                modelItems.forEach(i => i.classList.remove('active'));
                item.classList.add('active');
                currentModel = modelKey;
                modelNameHeader.innerText = PERSONAS[currentModel].name;
                chatContainer.innerHTML = '';
                chatHistory = [];
                // Auto-Welcome on Switch
                sendWelcomeMessage(currentModel);
            }
        });
    });

    // 4. Send Message Logic
    async function handleSend() {
        const text = messageInput.value.trim();
        if (!text) return;

        // Display User Message
        addMessage(text, 'user');
        messageInput.value = '';

        if (isCompareMode) {
            if (selectedCompareModels.size === 0) {
                addMessage("Please select at least one model from the sidebar to compare.", 'ai');
                return;
            }
            await handleCompareFetch(text);
        } else {
            await handleSingleFetch(text);
        }
    }

    sendBtn.addEventListener('click', handleSend);
    messageInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleSend();
    });

    // Single Fetch
    async function handleSingleFetch(text) {
        const loadingId = addMessage("Thinking...", 'ai', true);
        try {
            const response = await fetchAIResponse(text, currentModel, chatHistory);
            updateMessage(loadingId, response);
            // Update History logic is inside fetchAIResponse wrapper in reality, 
            // but for simple abstraction let's push here or handle inside.
            chatHistory.push({ role: "user", content: text });
            chatHistory.push({ role: "assistant", content: response });
        } catch (error) {
            updateMessage(loadingId, "Error: " + error.message);
        }
    }

    // Compare Fetch
    async function handleCompareFetch(text) {
        // Create Grid Container
        const gridId = addMessage("", 'ai-grid'); // Special type
        const gridContainer = document.getElementById(`msg-${gridId}`);
        gridContainer.innerHTML = '<div class="compare-grid"></div>';
        const innerGrid = gridContainer.querySelector('.compare-grid');

        // Create Loaders for each model
        const models = Array.from(selectedCompareModels);
        const modelLoaders = {}; // Map modelKey -> elementId

        models.forEach(modelKey => {
            const col = document.createElement('div');
            col.classList.add('compare-col');
            col.innerHTML = `
                <div class="compare-header">
                    <i class="fa-solid fa-robot"></i> ${PERSONAS[modelKey].name}
                </div>
                <div class="compare-body" id="comp-${gridId}-${modelKey}">Thinking...</div>
            `;
            innerGrid.appendChild(col);
            modelLoaders[modelKey] = `comp-${gridId}-${modelKey}`;
        });

        // Fetch concurrently
        // We do Not share history in compare mode usually to keep context clean, or just use 1-shot
        const promises = models.map(async (modelKey) => {
            try {
                // One-shot prompt with system prompt
                const response = await fetchAIResponse(text, modelKey, []);
                document.getElementById(modelLoaders[modelKey]).innerHTML = formatMarkdown(response);
            } catch (err) {
                document.getElementById(modelLoaders[modelKey]).innerText = "Error";
            }
        });

        await Promise.all(promises);
    }

    // Initial Welcome on Load
    // Ensure this runs AFTER everything is set up
    setTimeout(() => {
        if (!isCompareMode && chatContainer.children.length === 0) {
            sendWelcomeMessage(currentModel);
        }
    }, 500);

}); // End of Main DOMContentLoaded

// Helper: Add Message
function addMessage(text, sender, isLoading = false) {
    const chatContainer = document.getElementById('chatMessages');
    const div = document.createElement('div');
    const id = Date.now();

    div.setAttribute('id', `msg-${id}`);

    if (sender === 'ai-grid') {
        // Container for grid, no background style
        div.style.width = '100%';
    } else {
        div.classList.add('message', sender);
        if (isLoading) div.classList.add('loading-msg');
        div.innerHTML = formatMarkdown(text);
    }

    chatContainer.appendChild(div);
    chatContainer.scrollTop = chatContainer.scrollHeight;
    return id;
}

function updateMessage(id, newText) {
    const msgDiv = document.getElementById(`msg-${id}`);
    if (msgDiv) {
        msgDiv.classList.remove('loading-msg');
        msgDiv.innerHTML = formatMarkdown(newText);
    }
}

// Simple Markdown Formatter
function formatMarkdown(text) {
    if (!text) return "";
    let formatted = text
        .replace(/\n/g, '<br>')
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>');
    return formatted;
}

// --- CORE LOGIC UPDATE for Dynamic Prompts & Language ---

function getSystemPrompt(modelKey) {
    const lang = localStorage.getItem('site-lang') || 'bn';
    const persona = PERSONAS[modelKey];

    let prompt = `You are an Islamic AI specializing as a "${persona.role}". ${persona.desc}`;

    // Strict Protocol (Updated: NO Redundant Salam)
    prompt += `\nPROTOCOL:
    1. Answer the user's question directly, politely, and strictly in **Bangla**.
    2. You do NOT need to say "Assalamu Alaikum" or introduce yourself again.
    3. Stay strictly within your specific domain (${persona.name}).`;

    // Language Instruction: ALWAYS BANGLA
    prompt += `\nLANGUAGE REQUIREMENT: You MUST answer in **Bangla** (Bengali). Even if the user asks in English, reply in Bangla.`;

    return prompt;
}

// Random Islamic Quotes
const RANDOM_QUOTES = [
    "ধৈর্য ধরুন, নিশ্চয়ই আল্লাহ ধৈর্যশীলদের সাথে আছেন।",
    "তোমার রব তোমাকে শীঘ্রই এমন কিছু দেবেন যা পেয়ে তুমি সন্তুষ্ট হবে।",
    "নিশ্চয়ই কষ্টের সাথে স্বস্তি আছে।",
    "তোমরা আমাকে স্মরণ কর, আমিও তোমাদের স্মরণ করব।",
    "আল্লাহর রহমত থেকে নিরাশ হয়ো না।",
    "পৃথিবীর জীবন তো ধোঁকা ছাড়া আর কিছুই নয়।",
    "উত্তম কথা বলাও একটি সদকা।"
];

// Auto-Welcome Function
function sendWelcomeMessage(modelKey) {
    const persona = PERSONAS[modelKey];

    // Select Random Quote
    const randomQuote = RANDOM_QUOTES[Math.floor(Math.random() * RANDOM_QUOTES.length)];

    // Construct Welcome in Bangla with Quote
    const msg = `আসসালামু আলাইকুম! আমি **${persona.name}**।\n\n${persona.desc}\n\nদ্বীনি জ্ঞান অর্জনের এই যাত্রায় আপনার সহযাত্রী হতে পেরে আমি ধন্য। আপনার মনের যেকোনো জিজ্ঞাসা নিঃসঙ্কোচে বলুন—ইনশাআল্লাহ, আমি সাধ্যমতো চেষ্টা করব।\n\n> *"${randomQuote}"*`;

    addMessage(msg, 'ai');
}

async function fetchAIResponse(userMessage, modelKey, history) {
    const systemPrompt = getSystemPrompt(modelKey);
    const apiKey = await getApiKey();

    if (!apiKey) throw new Error("API Key not found in Database Config");

    const messages = [
        { role: "system", content: systemPrompt },
        ...history,
        { role: "user", content: userMessage }
    ];

    const body = {
        model: "openai/gpt-3.5-turbo",
        messages: messages
    };

    const response = await fetch(API_URL, {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${apiKey}`,
            "HTTP-Referer": window.location.href, // Dynamic Referer
            "X-Title": "Qalb-e-Noor",
            "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
    });

    if (!response.ok) throw new Error("API Limit or Key Error");

    const data = await response.json();
    return data.choices[0].message.content;
}

// Initial welcome message on page load
document.addEventListener('DOMContentLoaded', () => {
    // Assuming 'currentModel' is initialized elsewhere or defaults to a specific model
    // For now, let's assume a default model or that currentModel is set by the first active item
    // If currentModel is not yet defined, you might need to set a default here.
    // For this example, we'll assume it's available or set by the first active model.
    if (typeof currentModel !== 'undefined' && PERSONAS[currentModel]) {
        sendWelcomeMessage(currentModel);
    } else {
        // Fallback if currentModel isn't immediately available, e.g., pick the first one
        const firstModelKey = Object.keys(PERSONAS)[0];
        if (firstModelKey) {
            currentModel = firstModelKey; // Set currentModel if not already
            sendWelcomeMessage(currentModel);
        }
    }
});
