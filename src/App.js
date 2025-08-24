// PickFlix React App with Firebase Integration + GPT + Chat + Group Voting UI + UX Update + Movie/TV Merge

import React, { useState, useEffect } from 'react';
import { initializeApp } from "firebase/app";
import { getFirestore, doc, setDoc, getDoc, updateDoc, arrayUnion, onSnapshot } from "firebase/firestore";
import { v4 as uuidv4 } from 'uuid';
import { Button } from "./components/ui/button";
import { Card, CardContent } from "./components/ui/card";
import './App.css';
import axios from 'axios';
import { interpretGenreMood } from "./utils/gptUtils";

const TMDB_API_KEY = "b5cd575ad2bdf3524eaf02574a911088";

const firebaseConfig = {
  apiKey: "AIzaSyBWMGm24VB0cMnKkukrYiWv4-O7qF9GuZw",
  authDomain: "pickflix-53de2.firebaseapp.com",
  projectId: "pickflix-53de2",
  storageBucket: "pickflix-53de2.appspot.com",
  messagingSenderId: "317843234387",
  appId: "1:317843234387:web:87e969e8bb33660a30f0a6",
  measurementId: "G-G2NF2P36FC"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

export default function PickFlix() {
  const [roomId, setRoomId] = useState(null);
  const [createdRoomId, setCreatedRoomId] = useState(null);
  const [roomInput, setRoomInput] = useState("");
  const [step, setStep] = useState(0);
  const [groupPrefs, setGroupPrefs] = useState([]);
  const [currentPrefs, setCurrentPrefs] = useState({ genre: '', mood: '', runtime: 30 });
  const [votes, setVotes] = useState({});
  const [suggestions, setSuggestions] = useState([]);
  const [finalPick, setFinalPick] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState("");

  const createRoom = async () => {
    const id = roomInput.trim() || uuidv4().slice(0, 6);
    await setDoc(doc(db, "rooms", id), {
      preferences: [],
      votes: {},
      finalPick: null,
      messages: []
    });
    setRoomId(id);
    setCreatedRoomId(id);
    setStep(0);
  };

  const joinRoom = async (id) => {
    const docSnap = await getDoc(doc(db, "rooms", id));
    if (docSnap.exists()) {
      setRoomId(id);
      setGroupPrefs(docSnap.data().preferences);
      setVotes(docSnap.data().votes || {});
      setSuggestions(docSnap.data().suggestions || []);
      setMessages(docSnap.data().messages || []);
      setStep(0);
    }
  };

  const sendMessage = async () => {
    const trimmed = newMessage.trim();
    if (!trimmed) return;
    const docRef = doc(db, "rooms", roomId);
    await updateDoc(docRef, {
      messages: arrayUnion(trimmed)
    });
    setNewMessage("");
  };

  const handleAddPrefs = async () => {
    const roomRef = doc(db, "rooms", roomId);
    await updateDoc(roomRef, {
      preferences: arrayUnion(currentPrefs)
    });
    setCurrentPrefs({ genre: '', mood: '', runtime: 30 });
    setStep(1);
  };

  const fetchMoviesFromTMDb = async () => {
    const { genre: userGenre, mood: userMood } = currentPrefs;
    const gpt = await interpretGenreMood(userGenre, userMood);
    const genreId = gpt.genre_id;
    const keywords = gpt.keywords || [];

    const [movieRes, tvRes] = await Promise.all([
      axios.get("https://api.themoviedb.org/3/discover/movie", {
        params: {
          api_key: TMDB_API_KEY,
          sort_by: "popularity.desc",
          with_genres: genreId,
          page: 1
        }
      }),
      axios.get("https://api.themoviedb.org/3/discover/tv", {
        params: {
          api_key: TMDB_API_KEY,
          sort_by: "popularity.desc",
          with_genres: genreId,
          page: 1
        }
      })
    ]);

    const combined = [...movieRes.data.results, ...tvRes.data.results];
    const keywordMatch = (text) => keywords.some(kw => text?.toLowerCase().includes(kw.toLowerCase()));
    let filtered = combined.filter(item => keywordMatch(item.title || item.name) || keywordMatch(item.overview));
    if (filtered.length === 0) filtered = combined;

    const fetched = filtered.slice(0, 5).map(item => ({
      id: item.id,
      title: item.title || item.name,
      genre: userGenre || "Popular",
      mood: userMood || "Varied",
      runtime: item.runtime || item.episode_run_time?.[0] || 30,
      poster: `https://image.tmdb.org/t/p/w500${item.poster_path}`
    }));

    setSuggestions(fetched);
    setStep(2);

    await updateDoc(doc(db, "rooms", roomId), {
      suggestions: fetched
    });
  };

  const generateSuggestions = async () => {
    const docSnap = await getDoc(doc(db, "rooms", roomId));
    const prefs = docSnap.data().preferences;

    const genreCounts = {};
    const moodCounts = {};
    prefs.forEach(p => {
      genreCounts[p.genre] = (genreCounts[p.genre] || 0) + 1;
      moodCounts[p.mood] = (moodCounts[p.mood] || 0) + 1;
    });

    const topGenre = Object.entries(genreCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
    const topMood = Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0]?.[0];

    await fetchMoviesFromTMDb(topGenre, topMood);
  };

  const handleVote = async (movieId, liked) => {
    const docRef = doc(db, "rooms", roomId);
    const docSnap = await getDoc(docRef);
    const currentVotes = docSnap.data().votes || {};

    currentVotes[movieId] = (currentVotes[movieId] || 0) + (liked ? 1 : 0);

    await updateDoc(docRef, {
      votes: currentVotes
    });
  };

  useEffect(() => {
    if (!roomId) return;
    const unsub = onSnapshot(doc(db, "rooms", roomId), (docSnap) => {
      const data = docSnap.data();
      setGroupPrefs(data.preferences);
      setVotes(data.votes);
      setSuggestions(data.suggestions || []);
      setMessages(data.messages || []);
      if (data.finalPick) setFinalPick(data.finalPick);

      const groupSize = data.preferences.length;
      for (let id in data.votes) {
        if (data.votes[id] >= Math.ceil(groupSize * 0.75)) {
          const pick = data.suggestions?.find(m => m.id.toString() === id);
          if (pick) {
            updateDoc(doc(db, "rooms", roomId), { finalPick: pick });
          }
          break;
        }
      }
    });
    return () => unsub();
  }, [roomId]);

  return (
    <div className="app-container">
      <div className="banner">
        <h1 className="title"> PickFlix</h1>
        <p className="subtitle"> A Group-Powered Netflix Movie Selector</p>
      </div>

      {createdRoomId && (
        <p className="room-id">🧾 Room Code: <strong>{createdRoomId}</strong></p>
      )}

      {!roomId && (
        <div className="card">
          <input
            placeholder="Enter custom room code"
            value={roomInput}
            onChange={(e) => setRoomInput(e.target.value)}
            className="p-2 border w-full mb-2"
          />
          <Button onClick={createRoom} className="w-full mb-2">Create Room</Button>
          <div style={{marginBottom: '1rem'}}></div>
          <input placeholder="Join Room ID" onChange={e => joinRoom(e.target.value)} className="p-2 border w-full"/>
        </div>
      )}

      {roomId && step === 0 && (
        <div className="card">
          <input type="text" placeholder="Genre" value={currentPrefs.genre} onChange={e => setCurrentPrefs({ ...currentPrefs, genre: e.target.value })} className="p-2 border mb-2 w-full" />
          <input type="text" placeholder="Mood" value={currentPrefs.mood} onChange={e => setCurrentPrefs({ ...currentPrefs, mood: e.target.value })} className="p-2 border mb-2 w-full" />
          <input type="number" placeholder="Max runtime" value={currentPrefs.runtime} onChange={e => setCurrentPrefs({ ...currentPrefs, runtime: Number(e.target.value) })} className="p-2 border mb-2 w-full" />
          <Button onClick={handleAddPrefs} className="w-full">Submit Preferences</Button>
        </div>
      )}

      {step === 1 && (
        <div className="card">
          <p>Preferences collected: {groupPrefs.length}</p>
          <Button onClick={generateSuggestions} className="w-full">Generate Suggestions</Button>
        </div>
      )}

      {step === 2 && suggestions.length > 0 && !finalPick && (
        <div className="suggestions-grid">
          {suggestions.map(movie => (
            <Card key={movgit initie.id} className="suggestion-card">
              <CardContent>
                <img src={movie.poster} alt={movie.title} className="movie-poster" />
                <h2>{movie.title}</h2>
                <p>{movie.genre} | {movie.mood} | {movie.runtime} min</p>
                <div className="button-group flex flex-col gap-2">
                  <div className="flex gap-2">
                    <Button onClick={() => handleVote(movie.id, true)}>👍</Button>
                    <Button onClick={() => handleVote(movie.id, false)}>👎</Button>
                  </div>
                  <div className="text-sm text-gray-600">
                    👍 {votes[movie.id] || 0} / {Math.ceil(groupPrefs.length * 0.75)} to lock in
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {finalPick && (
        <div className="final-pick">
          <h2> Final Pick: {finalPick.title}</h2>
        </div>
      )}

      {roomId && (
        <div className="chat-box mt-4">
          <h3 className="font-semibold">💬 Group Chat</h3>
          <div className="chat-messages border p-2 mb-2 max-h-40 overflow-y-scroll">
            {messages.map((msg, index) => (
              <div key={index} className="text-sm mb-1">{msg}</div>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              placeholder="Type your message..."
              className="p-2 border w-full"
            />
            <Button onClick={sendMessage}>Send</Button>
          </div>
        </div>
      )}
    </div>
  );
}
