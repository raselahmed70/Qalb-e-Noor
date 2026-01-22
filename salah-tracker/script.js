
// Initialize Supabase
const supabaseUrl = 'https://hrrlgrnrvsjlekolwuoi.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhycmxncm5ydnNqbGVrb2x3dW9pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjkwOTAwOTYsImV4cCI6MjA4NDY2NjA5Nn0.XY8aSp1PqeGDuy8yT3r6WFt1D2pcq03nfe2374zotF4';

// Use 'sb' to avoid shadowing the global 'supabase' object provided by the CDN
const sb = supabase.createClient(supabaseUrl, supabaseKey);

// Current User State
let currentUser = null;
const currentDateStr = new Date().toISOString().split('T')[0];

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Check Session
    const session = localStorage.getItem('st_session');
    if (session) {
        currentUser = JSON.parse(session);
        showDashboard();
    } else {
        showAuth();
    }

    // 2. Load Leaderboard
    loadLeaderboard();

    // 3. Set Date
    document.getElementById('currentDate').innerText = new Date().toLocaleDateString('bn-BD', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    // 4. Toggle Profile Section
    const authSection = document.getElementById('authSection');
    const authHeader = authSection.querySelector('h2');
    authHeader.style.cursor = 'pointer';
    authHeader.addEventListener('click', () => {
        const form = document.getElementById('authForm');
        const profile = document.getElementById('userProfile');

        // If user is logged in, toggle profile info
        if (currentUser) {
            profile.style.display = (profile.style.display === 'none') ? 'block' : 'none';
        } else {
            // If not logged in, toggle login form/content
            // Only toggle if OTP section is NOT visible, to avoid confusion
            if (document.getElementById('otpSection').style.display === 'none') {
                form.style.display = (form.style.display === 'none') ? 'block' : 'none';
            }
        }
    });
});

// --- Auth Functions --- //

function showAuth() {
    document.getElementById('authForm').style.display = 'block';
    document.getElementById('otpSection').style.display = 'none'; // Reset OTP
    document.getElementById('userProfile').style.display = 'none';
    disableTracker(true);
}

function showDashboard() {
    document.getElementById('authForm').style.display = 'none';
    document.getElementById('otpSection').style.display = 'none';
    document.getElementById('userProfile').style.display = 'block';
    document.getElementById('userName').innerText = currentUser.full_name;
    document.getElementById('avatarPreview').src = currentUser.avatar_url || '../assets/logo.png';
    disableTracker(false);
    loadDailyLog();
    loadProfileStats();
}

function disableTracker(disabled) {
    const checkboxes = document.querySelectorAll('.salah-item input');
    checkboxes.forEach(cb => cb.disabled = disabled);
    document.getElementById('dailyDonation').disabled = disabled;
    if (disabled) {
        document.querySelector('.tracker-card').style.opacity = '0.5';
    } else {
        document.querySelector('.tracker-card').style.opacity = '1';
    }
}

async function handleAuth() {
    const email = document.getElementById('email').value;
    const btn = document.querySelector('.gradient-btn.w-100');

    if (!email) return alert('ইমেইল দিন');

    // Button Loading State
    const originalText = btn.innerText;
    btn.innerText = 'অপেক্ষা করুন...';
    btn.disabled = true;

    try {
        console.log("Sending OTP to:", email);

        // Passwordless Sign In (Magic Link / OTP)
        // If user exists = Login logic
        // If user new = Signup logic (auto handled by Supabase)
        let { data, error } = await sb.auth.signInWithOtp({
            email: email
        });

        if (error) {
            console.warn("OTP Send Error:", error.message);

            if (error.status === 429 || error.message.includes("Too many requests")) {
                alert("আপনি অনেকবার চেষ্টা করেছেন। দয়া করে কিছুক্ষণ (১-২ মিনিট) পর আবার চেষ্টা করুন।");
            } else {
                alert("সমস্যা হয়েছে: " + error.message);
            }
            // Reset
            btn.innerText = originalText;
            btn.disabled = false;
            return;
        }

        // Success - OTP Sent
        console.log("OTP Sent Successfully");

        // Switch UI to OTP Input
        document.getElementById('authForm').style.display = 'none';
        document.getElementById('otpSection').style.display = 'block';
        alert('আপনার ইমেইলে একটি কোড পাঠানো হয়েছে। কোডটি নিচে বসান।');

        // Reset Button for next time
        if (btn) {
            btn.innerText = originalText;
            btn.disabled = false;
        }

    } catch (err) {
        console.error(err);
        alert('সিস্টেম এরর: ' + err.message);
        if (btn) {
            btn.innerText = originalText;
            btn.disabled = false;
        }
    }
}

async function verifyOtp() {
    const email = document.getElementById('email').value;
    const token = document.getElementById('otpInput').value.trim();

    if (!token) return alert("কোড দিন");

    try {
        // Verify OTP - Use type: 'email' (Magic Link which is actually OTP code flow for signInWithOtp)
        // Or 'magiclink' depending on template, but usually 'email' works for the token verification.
        const { data, error } = await sb.auth.verifyOtp({
            email: email,
            token: token,
            type: 'email'
        });

        if (error) throw error;

        if (data.user && data.session) {
            alert("স্বাগতম! লগইন সফল। ✅");
            handleLoginSuccess(data.user);
        }

    } catch (error) {
        console.error("OTP Verification Error:", error);
        alert("ভেরিফিকেশন ব্যর্থ: " + error.message);
    }
}

async function handleLoginSuccess(user) {
    // Check Profile
    const { data: profile } = await sb.from('profiles').select('*').eq('id', user.id).single();

    if (profile) {
        currentUser = profile;
        localStorage.setItem('st_session', JSON.stringify(currentUser));
        showDashboard();
    } else {
        // Create Profile
        const email = user.email;
        const fullName = email.split('@')[0];
        const { error: insertError } = await sb.from('profiles').insert([
            { id: user.id, full_name: fullName, avatar_url: '' }
        ]);

        if (insertError) {
            console.error("Profile creation error:", insertError);
            // Sometimes profile exists but query failed properly above, retry select?
            // Or just proceed if error is duplicate key
            const { data: retryProfile } = await sb.from('profiles').select('*').eq('id', user.id).single();
            if (retryProfile) {
                currentUser = retryProfile;
                localStorage.setItem('st_session', JSON.stringify(currentUser));
                showDashboard();
            } else {
                alert("প্রোফাইল তৈরিতে সমস্যা হয়েছে: " + insertError.message);
            }
        } else {
            // Fetch Again
            const { data: newProfile } = await sb.from('profiles').select('*').eq('id', user.id).single();
            currentUser = newProfile;
            localStorage.setItem('st_session', JSON.stringify(currentUser));
            showDashboard();
        }
    }
}


function signOut() {
    sb.auth.signOut();
    localStorage.removeItem('st_session');
    currentUser = null;
    showAuth();
}

// --- Image Upload --- //
document.getElementById('avatarInput').addEventListener('change', async (e) => {
    if (!currentUser) return;
    const file = e.target.files[0];
    if (!file) return;

    try {
        const fileExt = file.name.split('.').pop();
        const fileName = `${currentUser.id}-${Math.random()}.${fileExt}`;
        const filePath = `${fileName}`;

        const { error: uploadError } = await sb.storage.from('avatars').upload(filePath, file);
        if (uploadError) throw uploadError;

        const { data: { publicUrl } } = sb.storage.from('avatars').getPublicUrl(filePath);

        await sb.from('profiles').update({ avatar_url: publicUrl }).eq('id', currentUser.id);

        currentUser.avatar_url = publicUrl;
        document.getElementById('avatarPreview').src = publicUrl;
        localStorage.setItem('st_session', JSON.stringify(currentUser));

    } catch (error) {
        alert('Error uploading image: ' + error.message);
    }
});

// --- Profile Name Edit --- //
window.toggleEditName = function () {
    const editGroup = document.getElementById('editNameGroup');
    const nameInput = document.getElementById('newNameInput');

    if (editGroup.style.display === 'none') {
        editGroup.style.display = 'block';
        nameInput.value = currentUser.full_name;
    } else {
        editGroup.style.display = 'none';
    }
};

window.saveName = async function () {
    if (!currentUser) return;
    const newName = document.getElementById('newNameInput').value.trim();

    if (!newName) return alert("নাম খালি রাখা যাবে না");
    if (newName === currentUser.full_name) {
        toggleEditName();
        return;
    }

    try {
        const { error } = await sb
            .from('profiles')
            .update({ full_name: newName })
            .eq('id', currentUser.id);

        if (error) throw error;

        // Update Local State
        currentUser.full_name = newName;
        document.getElementById('userName').innerText = newName;
        localStorage.setItem('st_session', JSON.stringify(currentUser));

        toggleEditName();
        loadLeaderboard();
        showToast("নাম আপডেট হয়েছে! ✅");

    } catch (error) {
        console.error("Name Update Error:", error);
        alert("নাম আপডেট করতে সমস্যা: " + error.message);
    }
};

// --- Tracking Logic --- //

async function loadDailyLog() {
    if (!currentUser) return;

    const { data, error } = await sb
        .from('salah_logs')
        .select('*')
        .eq('user_id', currentUser.id)
        .eq('date', currentDateStr)
        .single();

    if (data) {
        document.getElementById('checkFajr').checked = data.fajr;
        document.getElementById('checkDhuhr').checked = data.dhuhr;
        document.getElementById('checkAsr').checked = data.asr;
        document.getElementById('checkMaghrib').checked = data.maghrib;
        document.getElementById('checkIsha').checked = data.isha;
        document.getElementById('dailyDonation').value = data.donation_amount || '';
    } else {
        document.querySelectorAll('.salah-item input').forEach(i => i.checked = false);
        document.getElementById('dailyDonation').value = '';
    }
}

// Triggered by Checkboxes (Real-time)
async function updateSalah() {
    if (!currentUser) return;
    saveLog(false);
}

// Triggered by Input Blur
async function updateDonation() {
    if (!currentUser) return;
    saveLog(false);
}

// Triggered by Manual Button
async function manualSave() {
    if (!currentUser) return;
    saveLog(true);
}

async function saveLog(isManual = false) {
    const log = {
        user_id: currentUser.id,
        date: currentDateStr,
        fajr: document.getElementById('checkFajr').checked,
        dhuhr: document.getElementById('checkDhuhr').checked,
        asr: document.getElementById('checkAsr').checked,
        maghrib: document.getElementById('checkMaghrib').checked,
        isha: document.getElementById('checkIsha').checked,
        donation_amount: parseInt(document.getElementById('dailyDonation').value) || 0
    };

    let points = 0;
    if (log.fajr) points++;
    if (log.dhuhr) points++;
    if (log.asr) points++;
    if (log.maghrib) points++;
    if (log.isha) points++;

    log.daily_points = points;

    const { error } = await sb
        .from('salah_logs')
        .upsert(log, { onConflict: 'user_id, date' });

    if (!error) {
        loadProfileStats();
        loadLeaderboard();
        if (isManual) {
            alert('আলহামদুলিল্লাহ! সেভ হয়েছে।');
        } else {
            showToast('পয়েন্ট আপডেট হয়েছে: ' + points);
        }
    } else {
        console.error('Save Error:', error);
    }
}

// --- Leaderboard & Stats --- //

async function loadProfileStats() {
    if (!currentUser) return;

    const { data } = await sb
        .from('leaderboard')
        .select('total_salah_points, total_donations')
        .eq('id', currentUser.id)
        .single();

    if (data) {
        document.getElementById('totalPoints').innerText = data.total_salah_points;
        document.getElementById('totalDonation').innerText = '৳' + data.total_donations;
    }
}

async function loadLeaderboard() {
    const list = document.getElementById('leaderboardList');

    const { data: dailyLogs, error } = await sb
        .from('salah_logs')
        .select(`
            *,
            profiles (full_name, avatar_url)
        `)
        .eq('date', currentDateStr)
        .order('daily_points', { ascending: false })
        .limit(20);

    if (error || !dailyLogs || dailyLogs.length === 0) {
        list.innerHTML = '<div style="text-align: center; color: #aaa;">আজকের এখনো কেউ আমল শুরু করেনি। আপনিই প্রথম হোন!</div>';
        return;
    }

    list.innerHTML = dailyLogs.map((log, index) => {
        const p = log.profiles || {};
        const badges = [
            log.fajr ? '<span class="s-badge f">F</span>' : '<span class="s-badge dim">.</span>',
            log.dhuhr ? '<span class="s-badge d">D</span>' : '<span class="s-badge dim">.</span>',
            log.asr ? '<span class="s-badge a">A</span>' : '<span class="s-badge dim">.</span>',
            log.maghrib ? '<span class="s-badge m">M</span>' : '<span class="s-badge dim">.</span>',
            log.isha ? '<span class="s-badge i">I</span>' : '<span class="s-badge dim">.</span>'
        ].join('');

        const donationBadge = log.donation_amount > 0
            ? `<span class="d-badge" title="Donated ৳${log.donation_amount}">৳</span>`
            : '';

        return `
        <div class="lb-item">
            <div class="lb-rank top-${index + 1}">${index + 1}</div>
            <img src="${p.avatar_url || '../assets/logo.png'}" class="lb-avatar">
            <div class="lb-info">
                <span class="lb-name">${p.full_name || 'Anonymous'}</span>
                <div class="lb-badges">
                    ${badges} ${donationBadge}
                </div>
            </div>
            <div class="lb-score">
                <strong>${log.daily_points}</strong> pts
            </div>
            ${index < 3 ? '<i class="fa-solid fa-crown" style="color: gold; margin-left:10px;"></i>' : ''}
        </div>
    `}).join('');
}

// --- Toast Notification --- //
function showToast(msg) {
    const toast = document.createElement('div');
    toast.className = 'st-toast';
    toast.innerText = msg;
    document.body.appendChild(toast);

    // Animate
    requestAnimationFrame(() => {
        toast.style.opacity = '1';
        toast.style.transform = 'translateY(0) translateX(-50%)';
    });

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(20px) translateX(-50%)';
        setTimeout(() => toast.remove(), 300);
    }, 2000);
}
