<?php

namespace App\Http\Controllers\Api\Search;

use App\Http\Controllers\Controller;
use App\Http\Requests\Search\SearchMentorsRequest;
use App\Http\Resources\MentorSearchResultResource;
use App\Services\MentorSearch;
use App\Support\Iso8601;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Public mentor search (card 05). Rate limited per IP (throttle:public).
 */
class MentorSearchController extends Controller
{
    public function __invoke(SearchMentorsRequest $request, MentorSearch $search): AnonymousResourceCollection
    {
        $mentors = $search->search(
            skills: $request->skills(),
            minPrice: $request->minPrice(),
            maxPrice: $request->maxPrice(),
            from: $request->from(),
            to: $request->to(),
            perPage: $request->perPage(),
        );

        return MentorSearchResultResource::collection($mentors)->additional([
            // The filters as applied, so the UI can suggest which one to relax.
            'filters' => [
                'skills' => $request->skills(),
                'min_price_cents' => $request->minPrice(),
                'max_price_cents' => $request->maxPrice(),
                'from' => Iso8601::utc($request->from()),
                'to' => Iso8601::utc($request->to()),
            ],
            // Mentors bookable from now on, without any filter: 0 means "nobody is
            // available yet", > 0 with no results means "nothing matches the filters".
            // Without filters the result total is that same number: skip the extra query.
            'available_mentors_total' => $request->hasFilters() ? $search->countAvailableMentors() : $mentors->total(),
        ]);
    }
}
