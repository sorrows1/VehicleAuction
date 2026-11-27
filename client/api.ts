import { configureStore } from '@reduxjs/toolkit';
import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { setupListeners } from '@reduxjs/toolkit/query';
import type { Auction, Catalog, Session, Vehicle, VehicleInput } from '../shared/types.js';

type Credentials = { email: string; password: string };

const vehicleTags = (id: number) => ['Catalog', { type: 'Vehicle', id }] as const;

export const api = createApi({
  baseQuery: fetchBaseQuery({ baseUrl: '/api', credentials: 'same-origin' }),
  tagTypes: ['Catalog', 'Vehicle', 'Session'],
  refetchOnFocus: true,
  refetchOnReconnect: true,
  endpoints: (builder) => ({
    session: builder.query<Session, void>({
      query: () => '/auth/session',
      providesTags: ['Session'],
    }),
    signIn: builder.mutation<Session, Credentials>({
      query: (body) => ({ url: '/auth/login', method: 'POST', body }),
      invalidatesTags: ['Session'],
    }),
    signUp: builder.mutation<Session, Credentials & { name: string }>({
      query: (body) => ({ url: '/auth/signup', method: 'POST', body }),
      invalidatesTags: ['Session'],
    }),
    signOut: builder.mutation<null, void>({
      query: () => ({ url: '/auth/logout', method: 'POST' }),
      invalidatesTags: ['Session'],
    }),
    catalog: builder.query<Catalog, void>({
      query: () => '/vehicles',
      providesTags: ['Catalog'],
    }),
    auction: builder.query<Auction, number>({
      query: (id) => `/vehicles/${id}`,
      providesTags: (_result, _error, id) => [{ type: 'Vehicle', id }],
    }),
    placeBid: builder.mutation<unknown, { id: number; amount: number }>({
      query: ({ id, amount }) => ({ url: `/vehicles/${id}/bids`, method: 'POST', body: { amount } }),
      invalidatesTags: (_result, _error, { id }) => vehicleTags(id),
    }),
    createVehicle: builder.mutation<Vehicle, VehicleInput>({
      query: (body) => ({ url: '/admin/vehicles', method: 'POST', body }),
      invalidatesTags: (result) => result ? ['Catalog'] : [],
    }),
    updateVehicle: builder.mutation<Vehicle, { id: number; body: VehicleInput }>({
      query: ({ id, body }) => ({ url: `/admin/vehicles/${id}`, method: 'PUT', body }),
      invalidatesTags: (_result, _error, { id }) => vehicleTags(id),
    }),
    closeVehicle: builder.mutation<Vehicle, number>({
      query: (id) => ({ url: `/admin/vehicles/${id}/close`, method: 'POST' }),
      invalidatesTags: (_result, _error, id) => vehicleTags(id),
    }),
    deleteVehicle: builder.mutation<null, number>({
      query: (id) => ({ url: `/admin/vehicles/${id}`, method: 'DELETE' }),
      invalidatesTags: (_result, _error, id) => vehicleTags(id),
    }),
  }),
});

export const {
  useSessionQuery, useSignInMutation, useSignUpMutation, useSignOutMutation, useCatalogQuery,
  useAuctionQuery, usePlaceBidMutation, useCreateVehicleMutation, useUpdateVehicleMutation,
  useCloseVehicleMutation, useDeleteVehicleMutation,
} = api;

export const store = configureStore({
  reducer: { [api.reducerPath]: api.reducer },
  middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
});
setupListeners(store.dispatch);

export const liveQuery = { pollingInterval: 15_000, skipPollingIfUnfocused: true };

export function errorMessage(error: unknown, fallback: string) {
  if (error && typeof error === 'object' && 'data' in error) {
    const { data } = error;
    if (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string') {
      return data.message;
    }
  }
  return fallback;
}
