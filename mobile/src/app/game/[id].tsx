import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import Game from '../../screens/game';
export default function GamePage() { const { id } = useLocalSearchParams<{ id: string }>(); return <Game key={id} gameId={id} />; }
